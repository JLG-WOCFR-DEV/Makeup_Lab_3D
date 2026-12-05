//! Verre liquide réfractif `studio-glass-v1` (Lot 40d).
//!
//! Passe plein écran qui lit la scène déjà composée et la réfracte sous au plus
//! [`MAX_GLASS_SHAPES`] formes à distance signée (rectangle arrondi, pilule, squircle) :
//! profil de bord convexe, grossissement léger, aberration chromatique faible, flou de fond,
//! spéculaire de bord orienté par la lumière, ombre portée douce et ressort au toucher.
//!
//! Le shader [`GLASS_WGSL`] ne dépend ni de GPUI ni du DOM : il pourra être réutilisé par le
//! studio web (`wgslFn` en TSL) avec le même bloc uniforme [`GlassUniform`] (560 octets).
//! Les pixels hors des empreintes (forme + ombre) sont recopiés au bit près depuis la scène.
//!
//! Réimplémentation originale : la démo jeantimex/glass-effect-webgpu ne sert que de
//! référence comportementale (licence non clarifiée), aucune ligne n'en est reprise.

use bytemuck::{Pod, Zeroable};
use wgpu::{
    AddressMode, BindGroupDescriptor, BindGroupEntry, BindGroupLayout, BindGroupLayoutDescriptor,
    BindGroupLayoutEntry, BindingResource, BindingType, Buffer, BufferBindingType,
    BufferDescriptor, BufferUsages, ColorTargetState, ColorWrites, CommandEncoder, FilterMode,
    FragmentState, LoadOp, MipmapFilterMode, MultisampleState, Operations,
    PipelineLayoutDescriptor, PrimitiveState, RenderPassColorAttachment, RenderPassDescriptor,
    RenderPipeline, RenderPipelineDescriptor, Sampler, SamplerBindingType, SamplerDescriptor,
    ShaderModuleDescriptor, ShaderSource, ShaderStages, StoreOp, TextureView, VertexState,
};

use crate::{
    common::sampled_texture_2d,
    context::{COLOR_TARGET_FORMAT, DynamicRenderTarget, RenderContext},
};

/// Identifiant versionné du modèle optique. Changer une constante de [`GlassOptics::studio_v1`]
/// ou la formule du shader exige un nouveau modèle.
pub const STUDIO_GLASS_MODEL: &str = "studio-glass-v1";
/// Nombre maximal de formes de verre par passe.
pub const MAX_GLASS_SHAPES: usize = 8;
/// Source WGSL partagée (natif Metal et WebGPU).
pub const GLASS_WGSL: &str = include_str!("glass.wgsl");

/// Géométrie 2D d'une forme de verre.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum GlassShapeKind {
    /// Rectangle à coins en arcs de cercle.
    #[default]
    RoundedRect,
    /// Pilule : rayon = demi-côté le plus court.
    Pill,
    /// Rectangle à coins en squircle (norme L4, courbure continue).
    Squircle,
}

impl GlassShapeKind {
    #[must_use]
    pub fn code(self) -> f32 {
        match self {
            Self::RoundedRect => 0.0,
            Self::Pill => 1.0,
            Self::Squircle => 2.0,
        }
    }
}

/// Paramètres optiques d'une forme (pixels de la cible active).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct GlassOptics {
    /// Déplacement maximal de la scène au bord (px).
    pub refraction_px: f32,
    /// Largeur du biseau convexe (px).
    pub bevel_px: f32,
    /// Grossissement au centre (≥ 1).
    pub magnify: f32,
    /// Aberration chromatique relative (0..1).
    pub chroma: f32,
    /// Rayon du flou de fond (px).
    pub blur_px: f32,
    /// Intensité du liseré spéculaire (0..1).
    pub specular: f32,
    /// Opacité de l'ombre portée (0..1).
    pub shadow: f32,
    /// Épaisseur du liseré spéculaire (px).
    pub rim_px: f32,
}

impl GlassOptics {
    /// Constantes `studio-glass-v1` exprimées pour une cible d'environ 800 px de large ;
    /// [`GlassOptics::scaled`] les ramène à la résolution réelle.
    #[must_use]
    pub const fn studio_v1() -> Self {
        Self {
            refraction_px: 9.0,
            bevel_px: 14.0,
            magnify: 1.035,
            chroma: 0.18,
            blur_px: 3.5,
            specular: 0.38,
            shadow: 0.28,
            rim_px: 1.6,
        }
    }

    /// Met à l'échelle les longueurs (pas les rapports) pour un facteur de résolution donné.
    #[must_use]
    pub fn scaled(self, factor: f32) -> Self {
        let f = factor.max(0.05);
        Self {
            refraction_px: self.refraction_px * f,
            bevel_px: self.bevel_px * f,
            blur_px: self.blur_px * f,
            rim_px: (self.rim_px * f).max(0.75),
            ..self
        }
    }
}

impl Default for GlassOptics {
    fn default() -> Self {
        Self::studio_v1()
    }
}

/// Description CPU d'une forme de verre (coordonnées en pixels de la cible active).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct GlassShape {
    pub center: [f32; 2],
    pub half_size: [f32; 2],
    pub corner_radius: f32,
    pub kind: GlassShapeKind,
    pub opacity: f32,
    /// Pression du ressort (0 au repos, 1 enfoncé).
    pub press: f32,
    pub optics: GlassOptics,
}

impl GlassShape {
    /// Forme à partir d'un rectangle `(x, y, largeur, hauteur)` en pixels de la cible.
    #[must_use]
    pub fn from_rect(
        x: f32,
        y: f32,
        width: f32,
        height: f32,
        corner_radius: f32,
        kind: GlassShapeKind,
        optics: GlassOptics,
    ) -> Self {
        Self {
            center: [x + width * 0.5, y + height * 0.5],
            half_size: [width.max(1.0) * 0.5, height.max(1.0) * 0.5],
            corner_radius,
            kind,
            opacity: 1.0,
            press: 0.0,
            optics,
        }
    }

    #[must_use]
    pub fn to_uniform(&self) -> GlassShapeUniform {
        GlassShapeUniform {
            rect: [
                self.center[0],
                self.center[1],
                self.half_size[0],
                self.half_size[1],
            ],
            shape: [
                self.corner_radius.max(0.0),
                self.kind.code(),
                self.opacity.clamp(0.0, 1.0),
                self.press.clamp(0.0, 1.0),
            ],
            optics: [
                self.optics.refraction_px,
                self.optics.bevel_px,
                self.optics.magnify.max(1.0),
                self.optics.chroma.clamp(0.0, 1.0),
            ],
            lens: [
                self.optics.blur_px.max(0.0),
                self.optics.specular.clamp(0.0, 1.0),
                self.optics.shadow.clamp(0.0, 1.0),
                self.optics.rim_px.max(0.0),
            ],
        }
    }
}

/// Bloc uniforme d'une forme (64 octets).
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub struct GlassShapeUniform {
    /// `(centre_x, centre_y, demi_largeur, demi_hauteur)`
    pub rect: [f32; 4],
    /// `(rayon, type, opacité, pression)`
    pub shape: [f32; 4],
    /// `(réfraction, biseau, grossissement, aberration)`
    pub optics: [f32; 4],
    /// `(flou, spéculaire, ombre, liseré)`
    pub lens: [f32; 4],
}

/// Bloc uniforme complet de la passe (560 octets).
#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq, Pod, Zeroable)]
pub struct GlassUniform {
    /// `(largeur active, hauteur active, nombre de formes, activé)`
    pub header: [f32; 4],
    /// `(lumière x, lumière y, décalage d'ombre, flou d'ombre)`
    pub light: [f32; 4],
    /// `(r, g, b, force)`
    pub tint: [f32; 4],
    pub shapes: [GlassShapeUniform; MAX_GLASS_SHAPES],
}

impl GlassUniform {
    pub const SIZE_BYTES: usize = 560;

    /// Bloc activé, sans forme, pour une cible `width × height`. `scale` met à l'échelle
    /// l'ombre (même facteur que [`GlassOptics::scaled`]).
    #[must_use]
    pub fn new(width: u32, height: u32, scale: f32) -> Self {
        let s = scale.max(0.05);
        Self {
            header: [width as f32, height as f32, 0.0, 1.0],
            // Lumière clé du studio : en haut à gauche de l'écran.
            light: [-0.55, -0.83, 5.0 * s, 9.0 * s],
            tint: [0.045, 0.05, 0.068, 0.40],
            shapes: [GlassShapeUniform::default(); MAX_GLASS_SHAPES],
        }
    }

    /// Bloc désactivé : la passe recopie la scène au bit près.
    #[must_use]
    pub fn disabled(width: u32, height: u32) -> Self {
        let mut u = Self::new(width, height, 1.0);
        u.header[3] = 0.0;
        u
    }

    #[must_use]
    pub fn enabled(&self) -> bool {
        self.header[3] > 0.5
    }

    #[must_use]
    pub fn shape_count(&self) -> usize {
        (self.header[2].max(0.0) as usize).min(MAX_GLASS_SHAPES)
    }

    /// Ajoute une forme ; renvoie `false` au-delà de [`MAX_GLASS_SHAPES`].
    pub fn push(&mut self, shape: &GlassShape) -> bool {
        let n = self.shape_count();
        if n >= MAX_GLASS_SHAPES {
            return false;
        }
        self.shapes[n] = shape.to_uniform();
        self.header[2] = (n + 1) as f32;
        true
    }

    /// Portée de l'ombre au-delà des boîtes englobantes (miroir CPU du shader).
    #[must_use]
    pub fn shadow_reach(&self) -> f32 {
        self.light[2].abs() + 2.0 * self.light[3] + 2.0
    }

    /// `true` si le pixel `(x, y)` (coin haut gauche) peut être modifié par la passe.
    /// Hors de cette empreinte conservatrice, la sortie est identique à la scène au bit près.
    #[must_use]
    pub fn footprint_contains(&self, x: u32, y: u32) -> bool {
        if !self.enabled() {
            return false;
        }
        let p = [x as f32 + 0.5, y as f32 + 0.5];
        let reach = self.shadow_reach();
        self.shapes[..self.shape_count()].iter().any(|s| {
            if s.shape[2] <= 0.0 {
                return false;
            }
            let dx = (p[0] - s.rect[0]).abs() - s.rect[2];
            let dy = (p[1] - s.rect[1]).abs() - s.rect[3];
            dx.max(dy) <= reach
        })
    }
}

/// Axe de ressort amorti (intégration semi-implicite par sous-pas fixes).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct SpringAxis {
    pub value: f32,
    pub velocity: f32,
    pub target: f32,
    pub stiffness: f32,
    pub damping: f32,
}

impl SpringAxis {
    #[must_use]
    pub const fn new(stiffness: f32, damping: f32) -> Self {
        Self {
            value: 0.0,
            velocity: 0.0,
            target: 0.0,
            stiffness,
            damping,
        }
    }

    pub fn step(&mut self, dt: f32) {
        let steps = ((dt / (1.0 / 240.0)).ceil() as u32).clamp(1, 32);
        let h = dt / steps as f32;
        for _ in 0..steps {
            let accel = self.stiffness * (self.target - self.value) - self.damping * self.velocity;
            self.velocity += accel * h;
            self.value += self.velocity * h;
        }
    }

    #[must_use]
    pub fn settled(&self) -> bool {
        (self.value - self.target).abs() < 1e-3 && self.velocity.abs() < 1e-2
    }

    pub fn snap(&mut self) {
        self.value = self.target;
        self.velocity = 0.0;
    }
}

/// Ressort au toucher du verre : pression, étirement anisotrope au glisser, retour élastique.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct GlassSpring {
    pub press: SpringAxis,
    pub stretch_x: SpringAxis,
    pub stretch_y: SpringAxis,
    pub offset_x: SpringAxis,
    pub offset_y: SpringAxis,
}

impl Default for GlassSpring {
    fn default() -> Self {
        Self {
            press: SpringAxis::new(420.0, 26.0),
            stretch_x: SpringAxis::new(260.0, 14.0),
            stretch_y: SpringAxis::new(260.0, 14.0),
            offset_x: SpringAxis::new(300.0, 16.0),
            offset_y: SpringAxis::new(300.0, 16.0),
        }
    }
}

impl GlassSpring {
    /// Étirement maximal relatif au glisser.
    pub const MAX_STRETCH: f32 = 0.08;
    /// Décalage élastique maximal au glisser (px logiques).
    pub const MAX_OFFSET_PX: f32 = 12.0;

    pub fn press(&mut self) {
        self.press.target = 1.0;
    }

    /// Glisser depuis le point d'appui `(dx, dy)` px : décalage amorti (résistance
    /// élastique) et étirement dans l'axe dominant, compensé dans l'autre axe.
    pub fn drag(&mut self, dx: f32, dy: f32) {
        let elastic = |d: f32| Self::MAX_OFFSET_PX * (d / (Self::MAX_OFFSET_PX * 4.0)).tanh();
        self.offset_x.target = elastic(dx);
        self.offset_y.target = elastic(dy);
        let mag = (dx.hypot(dy) / 160.0).min(1.0) * Self::MAX_STRETCH;
        let total = dx.abs() + dy.abs() + 1e-3;
        let sx = mag * (dx.abs() / total);
        let sy = mag * (dy.abs() / total);
        self.stretch_x.target = sx - 0.5 * sy;
        self.stretch_y.target = sy - 0.5 * sx;
    }

    pub fn release(&mut self) {
        self.press.target = 0.0;
        self.stretch_x.target = 0.0;
        self.stretch_y.target = 0.0;
        self.offset_x.target = 0.0;
        self.offset_y.target = 0.0;
    }

    pub fn step(&mut self, dt: f32) {
        let dt = dt.clamp(0.0, 0.1);
        self.press.step(dt);
        self.stretch_x.step(dt);
        self.stretch_y.step(dt);
        self.offset_x.step(dt);
        self.offset_y.step(dt);
    }

    #[must_use]
    pub fn settled(&self) -> bool {
        self.press.settled()
            && self.stretch_x.settled()
            && self.stretch_y.settled()
            && self.offset_x.settled()
            && self.offset_y.settled()
    }

    /// Sans animation (réduction de mouvement) : rejoint immédiatement les cibles.
    pub fn snap(&mut self) {
        self.press.snap();
        self.stretch_x.snap();
        self.stretch_y.snap();
        self.offset_x.snap();
        self.offset_y.snap();
    }

    /// Applique le ressort à un rectangle `(x, y, w, h)` : pression (−3 %), étirement, décalage.
    #[must_use]
    pub fn deform_rect(&self, rect: [f32; 4]) -> [f32; 4] {
        let press = self.press.value.clamp(-0.2, 1.4);
        let sx = (1.0 - 0.03 * press + self.stretch_x.value).max(0.5);
        let sy = (1.0 - 0.03 * press + self.stretch_y.value).max(0.5);
        let cx = rect[0] + rect[2] * 0.5 + self.offset_x.value;
        let cy = rect[1] + rect[3] * 0.5 + self.offset_y.value;
        let w = rect[2] * sx;
        let h = rect[3] * sy;
        [cx - w * 0.5, cy - h * 0.5, w, h]
    }

    #[must_use]
    pub fn press_amount(&self) -> f32 {
        self.press.value.clamp(0.0, 1.0)
    }
}

/// Pipeline de rendu `studio-glass-v1`.
pub struct GlassPipeline {
    pipeline: RenderPipeline,
    bind_group_layout: BindGroupLayout,
    uniform_buffer: Buffer,
    sampler: Sampler,
}

impl GlassPipeline {
    #[must_use]
    pub fn new(ctx: &RenderContext) -> Self {
        let device = &ctx.device;
        let shader = device.create_shader_module(ShaderModuleDescriptor {
            label: Some("makeup-studio-glass-v1-wgsl"),
            source: ShaderSource::Wgsl(GLASS_WGSL.into()),
        });
        let bind_group_layout = device.create_bind_group_layout(&BindGroupLayoutDescriptor {
            label: Some("makeup-studio-glass-bgl"),
            entries: &[
                BindGroupLayoutEntry {
                    binding: 0,
                    visibility: ShaderStages::FRAGMENT,
                    ty: BindingType::Buffer {
                        ty: BufferBindingType::Uniform,
                        has_dynamic_offset: false,
                        min_binding_size: None,
                    },
                    count: None,
                },
                sampled_texture_2d(1),
                BindGroupLayoutEntry {
                    binding: 2,
                    visibility: ShaderStages::FRAGMENT,
                    ty: BindingType::Sampler(SamplerBindingType::Filtering),
                    count: None,
                },
            ],
        });
        let pipeline_layout = device.create_pipeline_layout(&PipelineLayoutDescriptor {
            label: Some("makeup-studio-glass-layout"),
            bind_group_layouts: &[Some(&bind_group_layout)],
            immediate_size: 0,
        });
        let pipeline = device.create_render_pipeline(&RenderPipelineDescriptor {
            label: Some("makeup-studio-glass-pipeline"),
            layout: Some(&pipeline_layout),
            vertex: VertexState {
                module: &shader,
                entry_point: Some("vs_main"),
                compilation_options: Default::default(),
                buffers: &[],
            },
            fragment: Some(FragmentState {
                module: &shader,
                entry_point: Some("fs_main"),
                compilation_options: Default::default(),
                targets: &[Some(ColorTargetState {
                    format: COLOR_TARGET_FORMAT,
                    blend: None,
                    write_mask: ColorWrites::ALL,
                })],
            }),
            primitive: PrimitiveState::default(),
            depth_stencil: None,
            multisample: MultisampleState::default(),
            multiview_mask: None,
            cache: ctx.pipeline_cache(),
        });
        let uniform_buffer = device.create_buffer(&BufferDescriptor {
            label: Some("makeup-studio-glass-uniform"),
            size: GlassUniform::SIZE_BYTES as u64,
            usage: BufferUsages::UNIFORM | BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let sampler = device.create_sampler(&SamplerDescriptor {
            label: Some("makeup-studio-glass-sampler"),
            address_mode_u: AddressMode::ClampToEdge,
            address_mode_v: AddressMode::ClampToEdge,
            address_mode_w: AddressMode::ClampToEdge,
            mag_filter: FilterMode::Linear,
            min_filter: FilterMode::Linear,
            mipmap_filter: MipmapFilterMode::Nearest,
            ..Default::default()
        });
        Self {
            pipeline,
            bind_group_layout,
            uniform_buffer,
            sampler,
        }
    }

    /// Encode la passe : lit `scene_view` (RGBA8, au moins aussi grande que la zone active
    /// de `target`) et écrit la scène vitrée dans la zone active de `target`.
    pub fn encode(
        &self,
        ctx: &RenderContext,
        encoder: &mut CommandEncoder,
        scene_view: &TextureView,
        target: &DynamicRenderTarget,
        uniform: &GlassUniform,
    ) {
        let (w, h) = target.active_dimensions();
        let mut block = *uniform;
        block.header[0] = w as f32;
        block.header[1] = h as f32;
        ctx.queue
            .write_buffer(&self.uniform_buffer, 0, bytemuck::bytes_of(&block));
        let bind_group = ctx.device.create_bind_group(&BindGroupDescriptor {
            label: Some("makeup-studio-glass-bg"),
            layout: &self.bind_group_layout,
            entries: &[
                BindGroupEntry {
                    binding: 0,
                    resource: self.uniform_buffer.as_entire_binding(),
                },
                BindGroupEntry {
                    binding: 1,
                    resource: BindingResource::TextureView(scene_view),
                },
                BindGroupEntry {
                    binding: 2,
                    resource: BindingResource::Sampler(&self.sampler),
                },
            ],
        });
        let mut pass = encoder.begin_render_pass(&RenderPassDescriptor {
            label: Some("makeup-studio-glass-pass"),
            color_attachments: &[Some(RenderPassColorAttachment {
                view: target.color_view(),
                resolve_target: None,
                depth_slice: None,
                ops: Operations {
                    load: LoadOp::Load,
                    store: StoreOp::Store,
                },
            })],
            depth_stencil_attachment: None,
            timestamp_writes: None,
            occlusion_query_set: None,
            multiview_mask: None,
        });
        pass.set_viewport(0.0, 0.0, w as f32, h as f32, 0.0, 1.0);
        pass.set_scissor_rect(0, 0, w, h);
        pass.set_pipeline(&self.pipeline);
        pass.set_bind_group(0, &bind_group, &[]);
        pass.draw(0..3, 0..1);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn uniform_layout_matches_wgsl_block() {
        assert_eq!(std::mem::size_of::<GlassShapeUniform>(), 64);
        assert_eq!(
            std::mem::size_of::<GlassUniform>(),
            GlassUniform::SIZE_BYTES
        );
        let mut u = GlassUniform::new(800, 500, 1.0);
        let shape = GlassShape::from_rect(
            100.0,
            420.0,
            360.0,
            48.0,
            24.0,
            GlassShapeKind::Pill,
            GlassOptics::studio_v1(),
        );
        for _ in 0..MAX_GLASS_SHAPES {
            assert!(u.push(&shape));
        }
        assert!(!u.push(&shape), "au plus 8 formes");
        assert_eq!(u.shape_count(), MAX_GLASS_SHAPES);
        assert!(u.footprint_contains(280, 444));
        assert!(!u.footprint_contains(10, 10));
        assert!(!GlassUniform::disabled(800, 500).footprint_contains(280, 444));
    }

    #[test]
    fn spring_presses_stretches_and_returns_to_rest() {
        let mut spring = GlassSpring::default();
        spring.press();
        spring.drag(60.0, 4.0);
        for _ in 0..30 {
            spring.step(1.0 / 60.0);
        }
        assert!(spring.press_amount() > 0.9);
        assert!(spring.offset_x.value > 3.0 && spring.offset_x.value <= GlassSpring::MAX_OFFSET_PX);
        assert!(spring.stretch_x.value > 0.0 && spring.stretch_y.value < 0.0);
        let rect = spring.deform_rect([0.0, 0.0, 400.0, 56.0]);
        assert!(rect[2] > 380.0 && rect[2] < 440.0);

        spring.release();
        let mut overshoot = false;
        for _ in 0..240 {
            spring.step(1.0 / 60.0);
            overshoot |= spring.offset_x.value < -0.05;
        }
        assert!(
            overshoot,
            "le retour doit rebondir légèrement (ressort sous-amorti)"
        );
        assert!(spring.settled());
        assert_eq!(
            spring
                .deform_rect([0.0, 0.0, 400.0, 56.0])
                .map(|v| (v * 100.0).round() / 100.0),
            [0.0, 0.0, 400.0, 56.0]
        );
    }
}
