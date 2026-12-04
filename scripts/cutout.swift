// Вирізає людей із фото (macOS Vision, локально): cutout <вхід> <вихід.png>
import Foundation
import Vision
import CoreImage
import ImageIO
import UniformTypeIdentifiers

let args = CommandLine.arguments
guard args.count >= 3, let src = CIImage(contentsOf: URL(fileURLWithPath: args[1]), options: [.applyOrientationProperty: true]) else {
  FileHandle.standardError.write("usage: cutout in out.png\n".data(using: .utf8)!); exit(2)
}
let handler = VNImageRequestHandler(ciImage: src)
let req = VNGenerateForegroundInstanceMaskRequest()
do {
  try handler.perform([req])
  guard let obs = req.results?.first, !obs.allInstances.isEmpty else { print("no-subject"); exit(3) }
  // лишаємо лише великі фігури: випадкова нога чи рука в кутку кадру не стає «людиною»
  let lab = obs.instanceMask
  CVPixelBufferLockBaseAddress(lab, .readOnly)
  var area = [Int: Int]()
  var top = [Int: Int]()
  let w = CVPixelBufferGetWidth(lab), h = CVPixelBufferGetHeight(lab), row = CVPixelBufferGetBytesPerRow(lab)
  let base = CVPixelBufferGetBaseAddress(lab)!.assumingMemoryBound(to: UInt8.self)
  for y in 0..<h { for x in 0..<w { let v = Int(base[y * row + x]); if v > 0 { area[v, default: 0] += 1; if top[v] == nil { top[v] = y } } } }
  CVPixelBufferUnlockBaseAddress(lab, .readOnly)
  let biggest = area.values.max() ?? 0
  var keep = IndexSet(obs.allInstances.filter { Double(area[$0] ?? 0) >= Double(biggest) * 0.4 })
  // режим --top: лише фігура, що сягає найвище (голова), решту (ноги в кадрі тощо) відкидаємо
  if args.contains("--top"), let best = obs.allInstances.min(by: { (top[$0] ?? .max) < (top[$1] ?? .max) }) { keep = IndexSet(integer: best) }
  let buf = try obs.generateMaskedImage(ofInstances: keep, from: handler, croppedToInstancesExtent: true)
  let img = CIImage(cvPixelBuffer: buf)
  let ctx = CIContext()
  guard let cg = ctx.createCGImage(img, from: img.extent),
        let dst = CGImageDestinationCreateWithURL(URL(fileURLWithPath: args[2]) as CFURL, UTType.png.identifier as CFString, 1, nil) else { exit(4) }
  CGImageDestinationAddImage(dst, cg, nil)
  CGImageDestinationFinalize(dst)
  print("ok \(cg.width)x\(cg.height) kept=\(keep.count)/\(obs.allInstances.count)")
} catch { print("error \(error)"); exit(5) }
