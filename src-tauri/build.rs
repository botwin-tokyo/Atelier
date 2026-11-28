fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        cc::Build::new()
            .file("native/pen_input.m")
            .file("native/pen_pressure.m")
            .flag("-fobjc-arc")
            .compile("atelier_pen");
        println!("cargo:rerun-if-changed=native/pen_input.m");
        println!("cargo:rerun-if-changed=native/pen_pressure.m");
        println!("cargo:rerun-if-changed=native/pen_pressure.h");
        println!("cargo:rerun-if-changed=native/viewsonic_report.h");
        println!("cargo:rustc-link-lib=framework=IOKit");
        println!("cargo:rustc-link-lib=framework=AppKit");
        println!("cargo:rustc-link-lib=framework=WebKit");
    }
    tauri_build::build()
}
