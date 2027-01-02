import SwiftUI

struct MacRootView: View {
    @Environment(\.gleamPalette) private var palette
    @State private var destination: GleamPrimaryDestination = .workbench
    @State private var columnVisibility: NavigationSplitViewVisibility = .all
    @State private var sidebarWidth: CGFloat = 248

    var body: some View {
        NavigationSplitView(columnVisibility: $columnVisibility) {
            MacTaskSidebar()
                .navigationSplitViewColumnWidth(min: 200, ideal: sidebarWidth, max: 360)
        } detail: {
            detail
                .background(palette.background)
        }
        .navigationSplitViewStyle(.balanced)
        .toolbar {
            ToolbarItem(placement: .navigation) {
                GleamWordmark()
            }
            ToolbarItem(placement: .principal) {
                MacPrimaryNav(destination: $destination)
            }
            ToolbarItemGroup(placement: .primaryAction) {
                Button("搜索", systemImage: "magnifyingglass") {}
                    .help("搜索任务与功能")
                Button("设置", systemImage: "slider.horizontal.3") {
                    destination = .settings
                }
                Button("现场", systemImage: "waveform.path.ecg") {}
                    .help("展开现场栏")
                Button("终端", systemImage: "rectangle.split.1x2") {}
                    .help("打开终端面板")
            }
        }
        .background(palette.background)
    }

    @ViewBuilder
    private var detail: some View {
        switch destination {
        case .workbench:
            MacWorkbenchHome()
        case .finance, .library, .automation, .safety, .settings:
            GleamPlaceholderPage(destination: destination)
        }
    }
}

private struct MacPrimaryNav: View {
    @Environment(\.gleamPalette) private var palette
    @Binding var destination: GleamPrimaryDestination

    var body: some View {
        HStack(spacing: 2) {
            ForEach(GleamPrimaryDestination.allCases) { item in
                Button(item.title) {
                    destination = item
                }
                .buttonStyle(.plain)
                .font(.system(size: 13, weight: destination == item ? .semibold : .regular))
                .foregroundStyle(destination == item ? palette.foreground : palette.foregroundMuted)
                .padding(.horizontal, 12)
                .frame(height: 32)
                .background(
                    destination == item ? palette.navSelection : Color.clear,
                    in: RoundedRectangle(cornerRadius: 6, style: .continuous)
                )
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("主导航")
    }
}

private struct MacTaskSidebar: View {
    @Environment(\.gleamPalette) private var palette

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(GleamCopy.taskRecords)
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(palette.foreground)
                .padding(.horizontal, 14)
                .padding(.top, 12)
                .padding(.bottom, 10)

            VStack(spacing: 6) {
                Button {} label: {
                    Label(GleamCopy.newTask, systemImage: "plus.circle")
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                .buttonStyle(.glassProminent)

                Button {} label: {
                    HStack {
                        Label(GleamCopy.searchCommands, systemImage: "magnifyingglass")
                        Spacer()
                        Text("⌘K")
                            .font(.system(size: 11, weight: .medium))
                            .foregroundStyle(palette.foregroundFaint)
                    }
                }
                .buttonStyle(.plain)
                .foregroundStyle(palette.foregroundMuted)
                .padding(.horizontal, 10)
                .frame(minHeight: 38)
            }
            .padding(.horizontal, 10)

            Text(GleamCopy.workspace)
                .font(.system(size: 11, weight: .medium))
                .foregroundStyle(palette.foregroundMuted)
                .padding(.horizontal, 16)
                .padding(.top, 18)
                .padding(.bottom, 8)

            ScrollView {
                GleamQuietStatusSamples()
                    .padding(.horizontal, 10)
            }

            Spacer()

            VStack(alignment: .leading, spacing: 4) {
                sidebarFoot("个人资料", symbol: "person.crop.circle")
                sidebarFoot("帮助", symbol: "questionmark.circle")
                sidebarFoot("设置", symbol: "gearshape")
            }
            .padding(12)
        }
    }

    private func sidebarFoot(_ title: String, symbol: String) -> some View {
        Label(title, systemImage: symbol)
            .font(.system(size: 13))
            .foregroundStyle(palette.foregroundMuted)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 8)
            .frame(minHeight: 32)
    }
}

private struct MacWorkbenchHome: View {
    @Environment(\.gleamPalette) private var palette

    var body: some View {
        GeometryReader { proxy in
            let wide = proxy.size.width >= 860
            Group {
                if wide {
                    HStack(alignment: .center, spacing: 56) {
                        GleamHomeHero()
                            .frame(maxWidth: 420, alignment: .leading)
                        GleamComposer()
                            .frame(maxWidth: 520)
                    }
                    .padding(.horizontal, 48)
                } else {
                    VStack(alignment: .leading, spacing: 28) {
                        GleamHomeHero()
                        GleamComposer()
                    }
                    .padding(28)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .background(palette.background)
    }
}
