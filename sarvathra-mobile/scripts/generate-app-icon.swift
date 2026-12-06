import AppKit

// Original Sarvathra waveform mark. Run from the repository root with `swift scripts/generate-app-icon.swift`.
let size: CGFloat = 1024
let image = NSImage(size: NSSize(width: size, height: size))
image.lockFocus()
let colors = [NSColor(srgbRed: 114/255, green: 195/255, blue: 241/255, alpha: 1), NSColor(srgbRed: 254/255, green: 231/255, blue: 201/255, alpha: 1)]
NSGradient(colors: colors)!.draw(in: NSRect(x: 0, y: 0, width: size, height: size), angle: -90)
NSColor(srgbRed: 16/255, green: 27/255, blue: 53/255, alpha: 1).setFill()
for (index, height) in [160.0, 290.0, 420.0, 290.0, 160.0].enumerated() {
    NSBezierPath(roundedRect: NSRect(x: 294 + Double(index) * 90, y: (1024 - height)/2, width: 64, height: height), xRadius: 18, yRadius: 18).fill()
}
image.unlockFocus()
let png = NSBitmapImageRep(data: image.tiffRepresentation!)!.representation(using: .png, properties: [:])!
try png.write(to: URL(fileURLWithPath: "assets/images/sarvathra-icon.png"))
