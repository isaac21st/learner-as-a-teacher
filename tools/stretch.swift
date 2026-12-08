// Slow speech down without changing its pitch, using Apple's time-pitch unit (built into macOS).
//   stretch <in.aiff> <out.aiff> <length multiplier, e.g. 2.0 = twice as long>
import AVFoundation

let args = CommandLine.arguments
guard args.count == 4, let factor = Double(args[3]), factor > 0 else {
  FileHandle.standardError.write("usage: stretch in out factor\n".data(using: .utf8)!); exit(2)
}
func run() throws {
  let input = try AVAudioFile(forReading: URL(fileURLWithPath: args[1]))
  let format = input.processingFormat
  let engine = AVAudioEngine()
  let player = AVAudioPlayerNode()
  let pitch = AVAudioUnitTimePitch()
  pitch.rate = Float(1.0 / factor)
  pitch.overlap = 32 // smoother result for speech
  engine.attach(player); engine.attach(pitch)
  engine.connect(player, to: pitch, format: format)
  engine.connect(pitch, to: engine.mainMixerNode, format: format)
  try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 4096)
  try engine.start()
  player.scheduleFile(input, at: nil)
  player.play()
  let output = try AVAudioFile(forWriting: URL(fileURLWithPath: args[2]), settings: input.fileFormat.settings,
                               commonFormat: format.commonFormat, interleaved: format.isInterleaved)
  let buffer = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: engine.manualRenderingMaximumFrameCount)!
  let total = AVAudioFramePosition(Double(input.length) * factor)
  while engine.manualRenderingSampleTime < total {
    let n = min(AVAudioFrameCount(total - engine.manualRenderingSampleTime), buffer.frameCapacity)
    guard try engine.renderOffline(n, to: buffer) == .success else { break }
    try output.write(from: buffer)
  }
  player.stop(); engine.stop()
}  // output file is closed when it goes out of scope here

do { try run() } catch { FileHandle.standardError.write("\(error)\n".data(using: .utf8)!); exit(1) }
