fn main() {
    println!("cargo:rerun-if-env-changed=HYPERPOLYMATH_URL");
    tauri_build::build()
}
