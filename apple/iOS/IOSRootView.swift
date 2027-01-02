import SwiftUI

struct IOSRootView: View {
    @Environment(\.gleamPalette) private var palette
    @State private var tab: GleamPrimaryDestination = .workbench

    var body: some View {
        TabView(selection: $tab) {
            ForEach(GleamPrimaryDestination.allCases) { destination in
                Tab(destination.title, systemImage: destination.symbol, value: destination) {
                    NavigationStack {
                        iosPage(for: destination)
                            .navigationTitle(destination == .workbench ? "微光" : destination.title)
                            .navigationBarTitleDisplayMode(.inline)
                    }
                }
            }
        }
        .tabBarMinimizeBehavior(.onScrollDown)
        .tint(palette.accent)
    }

    @ViewBuilder
    private func iosPage(for destination: GleamPrimaryDestination) -> some View {
        switch destination {
        case .workbench:
            IOSWorkbenchHome()
        case .finance, .library, .automation, .safety, .settings:
            GleamPlaceholderPage(destination: destination)
        }
    }
}

private struct IOSWorkbenchHome: View {
    @Environment(\.gleamPalette) private var palette

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 28) {
                GleamHomeHero()
                GleamComposerStandalone()
            }
            .padding(.horizontal, 20)
            .padding(.top, 12)
            .padding(.bottom, 28)
        }
        .background(palette.background)
        .scrollEdgeEffectStyle(.soft, for: .bottom)
    }
}
