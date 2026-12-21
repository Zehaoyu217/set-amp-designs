// OCR page images with the macOS Vision framework; prints one text line per printed line, top to bottom.
// Usage: ocr [--lang=en-US,ru-RU] page.png [...]. Language correction is off so digits are never "corrected".
import Foundation
import Vision
import AppKit

struct Item { let x: Double; let y: Double; let h: Double; let s: String }
var langs = ["en-US"]
var files: [String] = []
for a in CommandLine.arguments.dropFirst() {
    if a.hasPrefix("--lang=") { langs = a.dropFirst(7).split(separator: ",").map(String.init) } else { files.append(a) }
}
for path in files {
    guard let img = NSImage(contentsOfFile: path),
          let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else { print("## cannot read \(path)"); continue }
    let req = VNRecognizeTextRequest()
    req.recognitionLevel = .accurate
    req.usesLanguageCorrection = false
    req.recognitionLanguages = langs
    do { try VNImageRequestHandler(cgImage: cg, options: [:]).perform([req]) } catch { print("## OCR failed \(path): \(error)"); continue }
    var items: [Item] = (req.results ?? []).compactMap { o in
        guard let c = o.topCandidates(1).first else { return nil }
        let b = o.boundingBox
        return Item(x: Double(b.minX), y: Double(1 - b.maxY), h: Double(b.height), s: c.string)
    }
    items.sort { $0.y < $1.y }
    var lines: [[Item]] = []
    for it in items {
        let cy = it.y + it.h / 2
        if let ref = lines.last?.first, abs((ref.y + ref.h / 2) - cy) < max(ref.h, it.h) * 0.5 {
            lines[lines.count - 1].append(it)
        } else { lines.append([it]) }
    }
    print("## OCR (macOS Vision) of \(URL(fileURLWithPath: path).lastPathComponent)")
    for l in lines { print(l.sorted { $0.x < $1.x }.map { $0.s }.joined(separator: "  ")) }
}
