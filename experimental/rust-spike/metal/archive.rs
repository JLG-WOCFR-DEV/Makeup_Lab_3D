// Adaptateur expérimental pour les deux descripteurs du spike, sur macOS.
use objc2::rc::Retained;
use objc2::runtime::ProtocolObject;
use objc2_foundation::{NSArray, NSError, NSString, NSURL};
use objc2_metal::{MTLBinaryArchive, MTLBinaryArchiveDescriptor, MTLDevice, MTLPipelineOption};

type Archive = ProtocolObject<dyn MTLBinaryArchive>;

pub(super) fn configure(
    device: &ProtocolObject<dyn MTLDevice>,
    label: Option<&str>,
    add_functions: impl FnOnce(&Archive) -> Result<(), Retained<NSError>>,
    attach: impl FnOnce(&NSArray<Archive>),
) -> MTLPipelineOption {
    // wgpu crée aussi ses propres pipelines pendant request_device.
    let name = match label {
        Some("projection") => "compute.bin",
        Some("faces") => "render.bin",
        _ => return MTLPipelineOption::empty(),
    };
    let dir = std::env::var("MAKEUP_METAL_ARCHIVES").expect("répertoire du banc");
    let path = std::path::Path::new(&dir).join(name);
    let url = NSURL::fileURLWithPath(&NSString::from_str(path.to_str().unwrap()));
    let desc = MTLBinaryArchiveDescriptor::new();
    match std::env::var("MAKEUP_METAL_ARCHIVE_MODE").as_deref() {
        Ok("write") => {
            let archive = device
                .newBinaryArchiveWithDescriptor_error(&desc)
                .expect("création de l’archive");
            add_functions(&archive).expect("ajout du pipeline");
            archive
                .serializeToURL_error(&url)
                .expect("écriture de l’archive");
            MTLPipelineOption::empty()
        }
        Ok("read") => {
            desc.setUrl(Some(&url));
            let archive = device
                .newBinaryArchiveWithDescriptor_error(&desc)
                .expect("lecture de l’archive");
            attach(&NSArray::from_retained_slice(&[archive]));
            MTLPipelineOption::FailOnBinaryArchiveMiss
        }
        _ => panic!("mode de mesure attendu : write ou read"),
    }
}
