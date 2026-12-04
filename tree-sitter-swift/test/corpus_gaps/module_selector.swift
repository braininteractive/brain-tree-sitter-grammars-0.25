// Module selectors (`Module::Name`), new in Swift 6.x, are not supported: `::` is an ERROR.
func configure() {
    let verification: NIOSSL::CertificateVerification = .fullVerification
    _ = verification
}
