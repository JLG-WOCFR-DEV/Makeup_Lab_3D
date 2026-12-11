#[cfg(target_arch = "wasm32")]
use gpui::{prelude::*, *};
#[cfg(not(target_arch = "wasm32"))]
use gpui_kit::{component::button::Button, prelude::*, *};
use std::sync::Arc;

#[cfg(target_arch = "wasm32")]
thread_local! {
    static LAST_FRAME: std::cell::Cell<Option<bool>> = const { std::cell::Cell::new(None) };
}

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen::prelude::wasm_bindgen]
pub fn visible_after_frame() -> Option<bool> {
    LAST_FRAME.get()
}

struct View {
    image: Arc<RenderImage>,
    visible: bool,
}

impl Render for View {
    fn render(&mut self, _window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        #[cfg(target_arch = "wasm32")]
        {
            let visible = self.visible;
            _window.on_next_frame(move |_, _| LAST_FRAME.set(Some(visible)));
        }
        #[cfg(not(target_arch = "wasm32"))]
        let control = Button::new("afficher").label("Afficher / masquer la géométrie");
        #[cfg(target_arch = "wasm32")]
        let control = div()
            .id("afficher")
            .min_h(px(44.0))
            .role(Role::Button)
            .tab_index(0)
            .aria_label("Afficher / masquer la géométrie")
            .child("Afficher / masquer la géométrie")
            .on_key_down(cx.listener(|view, event: &KeyDownEvent, _, cx| {
                if matches!(event.keystroke.key.as_str(), "enter" | "space") {
                    view.visible = !view.visible;
                    cx.notify();
                }
            }));
        div()
            .flex()
            .tab_group()
            .bg(rgb(0xffffff))
            .text_color(rgb(0x161616))
            .child(control.on_click(cx.listener(|view, _, _, cx| {
                view.visible = !view.visible;
                cx.notify();
            })))
            .when(self.visible, |row| {
                row.child(img(self.image.clone()).size(px(crate::SIDE as f32)))
            })
    }
}

fn convert(mut frame: crate::Frame) -> Arc<RenderImage> {
    // Le contrat RenderImage de GPUI attend l'ordre BGRA.
    for pixel in frame.rgba.as_chunks_mut::<4>().0 {
        pixel.swap(0, 2);
    }
    let bitmap = image::RgbaImage::from_raw(crate::SIDE, crate::SIDE, frame.rgba).unwrap();
    Arc::new(RenderImage::new(vec![image::Frame::new(bitmap)]))
}

#[cfg(not(target_arch = "wasm32"))]
pub fn open(frame: crate::Frame, visible: bool) {
    let image = convert(frame);
    let start = std::time::Instant::now();
    gpui_kit::application().run(move |cx| {
        gpui_kit::init(cx);
        let options = WindowOptions {
            show: visible,
            focus: visible,
            ..Default::default()
        };
        // gpui-kit 0.13 : ouverture asynchrone ; la tâche est détachée pour ne pas annuler l'ouverture.
        let opening = gpui_kit::open_window(options, cx, move |_, cx| {
            cx.new(|_| View {
                image,
                visible: true,
            })
        });
        cx.spawn(async move |cx| {
            let (window, _) = opening.await.expect("création de la fenêtre GPUI");
            if !visible {
                cx.update(|cx| compose_hidden(cx, window, start));
            }
        })
        .detach();
    });
}

#[cfg(not(target_arch = "wasm32"))]
fn compose_hidden(cx: &mut App, window: AnyWindowHandle, start: std::time::Instant) {
    window
        .update(cx, |_, window, cx| {
            window.draw(cx).clear(cx);
            #[cfg(feature = "capture")]
            {
                let rendered = window.render_to_image().expect("rendu GPUI hors écran");
                let pink = rendered
                    .pixels()
                    .filter(|p| {
                        p[0] > 220 && (70..160).contains(&p[1]) && (90..180).contains(&p[2])
                    })
                    .count();
                assert!(
                    pink > 200,
                    "géométrie absente dans la composition GPUI : {pink}"
                );
                println!("gpui_pixels_rose={pink}");
            }
        })
        .expect("composition de la fenêtre masquée");
    println!(
        "gpui_ouverture_composition_ms={:.3}",
        start.elapsed().as_secs_f64() * 1000.
    );
    cx.quit();
}

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen::prelude::wasm_bindgen]
pub async fn open_ui(font: Vec<u8>) -> Result<(), String> {
    let frame = crate::draw(wgpu::Instance::default(), None).await?;
    let image = convert(frame);
    gpui_platform::web_init();
    gpui_platform::single_threaded_web().run(move |cx| {
        cx.text_system()
            .add_fonts(vec![font.into()])
            .expect("police du panneau GPUI");
        // gpui-fast 0.1.22 : ouverture asynchrone ; une tâche abandonnée annulerait l'ouverture.
        cx.open_window(WindowOptions::default(), move |_, cx| {
            cx.new(|_| View {
                image,
                visible: true,
            })
        })
        .detach_and_log_err(cx);
    });
    Ok(())
}
