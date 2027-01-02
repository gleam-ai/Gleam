import AVFoundation
import Combine
import Foundation
import Speech

@MainActor
final class GleamSpeech: ObservableObject {
    @Published var isListening = false
    @Published var note = ""

    private var recognizer = SFSpeechRecognizer(locale: Locale(identifier: "zh-CN"))
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private let engine = AVAudioEngine()

    func toggle(into draft: @escaping (String) -> Void) {
        if isListening {
            stop()
            return
        }
        Task { await start(into: draft) }
    }

    func stop() {
        engine.stop()
        engine.inputNode.removeTap(onBus: 0)
        request?.endAudio()
        task?.cancel()
        request = nil
        task = nil
        isListening = false
    }

    private func start(into draft: @escaping (String) -> Void) async {
        note = ""
        let speech = await withCheckedContinuation { continuation in
            SFSpeechRecognizer.requestAuthorization { status in
                continuation.resume(returning: status)
            }
        }
        guard speech == .authorized else {
            note = "没有语音识别权限，听写没有开始。"
            return
        }
        let mic = await AVAudioApplication.requestRecordPermission()
        guard mic else {
            note = "没有麦克风权限，听写没有开始。"
            return
        }
        guard let recognizer, recognizer.isAvailable else {
            note = "这台设备现在不能做语音识别。"
            return
        }

        stop()
        let request = SFSpeechAudioBufferRecognitionRequest()
        request.shouldReportPartialResults = true
        self.request = request
        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0)
        input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
            request.append(buffer)
        }
        do {
            try engine.start()
        } catch {
            note = "麦克风没有打开：\(error.localizedDescription)"
            stop()
            return
        }
        isListening = true
        task = recognizer.recognitionTask(with: request) { [weak self] result, error in
            Task { @MainActor in
                if let result {
                    draft(result.bestTranscription.formattedString)
                    if result.isFinal {
                        self?.stop()
                    }
                }
                if error != nil {
                    self?.stop()
                }
            }
        }
    }
}
