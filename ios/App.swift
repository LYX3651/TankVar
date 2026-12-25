import UIKit
import WebKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        application.isIdleTimerDisabled = true
        window = UIWindow(frame: UIScreen.main.bounds)
        window?.rootViewController = GameController()
        window?.makeKeyAndVisible()
        return true
    }
}

/// 页面走自定义的 tank:// 协议，资源全部来自应用包内的 web 目录
final class AssetHandler: NSObject, WKURLSchemeHandler {
    private let root = Bundle.main.bundleURL.appendingPathComponent("web")
    static let biliFile = FileManager.default.temporaryDirectory.appendingPathComponent("bili.m4a")

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        let name = String(url.path.drop(while: { $0 == "/" }))
        let file = name == "bili.m4a" ? Self.biliFile : root.appendingPathComponent(name)
        let types = ["html": "text/html", "js": "text/javascript", "css": "text/css", "m4a": "audio/mp4"]
        let data = name.contains("..") ? nil : try? Data(contentsOf: file)
        let response = HTTPURLResponse(url: url, statusCode: data == nil ? 404 : 200, httpVersion: "HTTP/1.1", headerFields: [
            "Content-Type": (types[file.pathExtension] ?? "application/octet-stream") + "; charset=utf-8",
            "Content-Length": String(data?.count ?? 0),
            "Cache-Control": "no-store"
        ])!
        task.didReceive(response)
        task.didReceive(data ?? Data())
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

final class GameController: UIViewController, WKScriptMessageHandler {
    private var web: WKWebView!
    private var extracting = false

    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .landscape }
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { .all }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(AssetHandler(), forURLScheme: "tank")
        config.userContentController.add(self, name: "bili")
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        web = WKWebView(frame: view.bounds, configuration: config)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.scrollView.isScrollEnabled = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.isOpaque = false
        web.backgroundColor = .black
        view.addSubview(web)
        web.load(URLRequest(url: URL(string: "tank://app/index.html")!))
        NotificationCenter.default.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { [weak self] _ in
            self?.web.evaluateJavaScript("window.TV && TV.pause && TV.pause()")
        }
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "bili", let input = message.body as? String, !extracting else { return }
        extracting = true
        Task { @MainActor in
            var ok = true
            var info = ""
            do {
                info = try await Bili.download(input, to: AssetHandler.biliFile)
            } catch {
                ok = false
                info = error.localizedDescription
            }
            extracting = false
            let quoted = String(data: (try? JSONEncoder().encode(info)) ?? Data("\"\"".utf8), encoding: .utf8)!
            _ = try? await web.evaluateJavaScript("TV.onBili(\(ok),\(quoted))")
        }
    }
}
