// Macros, observation and previews.

import Observation
import SwiftUI

@attached(member, names: named(_$registrar), named(_$willModify))
@attached(extension, conformances: Observable)
public macro TrackedState() = #externalMacro(module: "TrackingMacros", type: "TrackedStateMacro")

@freestanding(expression)
public macro stringify<T>(_ value: T) -> (T, String) = #externalMacro(module: "TrackingMacros", type: "StringifyMacro")

public protocol TrackedValue {
    var _$id: Int { get }
    mutating func _$willModify()
}

struct Model: TrackedValue {
    let _$registrar = Registrar()
    var _$id: Int { 0 }

    mutating func _$willModify() {
        _$registrar.willSet(self, keyPath: \.name)
    }

    var name = ""
}

@Observable
final class Settings {
    var volume = 0.5
    @ObservationIgnored var cache: [String: Int] = [:]
}

func check() {
    let (value, text) = #stringify(1 + 2)
    #expect(value == 3)
    print(text)
}

@available(macOS 14, iOS 17, *)
#Preview("Settings") {
    @Previewable @State var on = false
    Toggle("Enabled", isOn: $on)
}
