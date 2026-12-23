import UIKit
import Capacitor
import WebKit

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Override point for customization after application launch.
        return true
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        // Called when the app was launched with a url. Feel free to add additional processing here,
        // but if you want the App API to support tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(app, open: url, options: options)
    }

    func application(_ application: UIApplication, continue userActivity: NSUserActivity, restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
        // Called when the app was launched with an activity, including Universal Links.
        // Feel free to add additional processing here, but if you want the App API to support
        // tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(application, continue: userActivity, restorationHandler: restorationHandler)
    }

}

// iOS 27 terminates apps built with the iOS 27 SDK that haven't adopted the
// UIScene lifecycle. The window and Main storyboard are now set up per scene
// (see UIApplicationSceneManifest in Info.plist). Kept in this file so the
// Xcode project doesn't need a new file reference.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {

    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        // The window and root view controller come from UISceneStoryboardFile (Main).
        guard scene is UIWindowScene else { return }

        // iPad: give the web pages the phone-shaped viewport they were designed
        // for, scaled up to fill the screen (see StageContainerViewController).
        if UIDevice.current.userInterfaceIdiom == .pad, let window = window,
           let root = window.rootViewController, !(root is StageContainerViewController) {
            window.rootViewController = StageContainerViewController(child: root)
        }

        // Forward a URL or user activity that launched the app, like the app delegate did before.
        if let url = connectionOptions.urlContexts.first?.url {
            _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: url, options: [:])
        }
        if let userActivity = connectionOptions.userActivities.first {
            _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, continue: userActivity, restorationHandler: { _ in })
        }
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        guard let url = URLContexts.first?.url else { return }
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: url, options: [:])
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, continue: userActivity, restorationHandler: { _ in })
    }

}

// Responsive stage for iPad (GC-76). The pages are laid out for a phone-sized
// viewport (430 CSS px wide portrait, 932 landscape). The web view fills the
// SAFE AREA's full width (status bar and home indicator are never covered) and
// responsive-stage.js (www/assets, injected here, shared with Android) forces
// every page's viewport to that width, so WebKit scales the page to the
// display, sharply, with the layout a phone gets; pages taller than the screen
// scroll. When a page's content is shorter than the screen, the empty area
// below it is cropped and the stage is centred; the strips around the web view
// (status bar zone, crop bars) take the colour of the page's own top/bottom
// edge, so every screen looks uniform. iPhones are unchanged: the stage is only
// installed on iPad.
final class StageBridgeViewController: CAPBridgeViewController, WKScriptMessageHandler {
    // Portrait only on every device (Roy, 18.12): one uniform layout even when the device is turned.
    // Locked here, at runtime, and NOT by trimming UISupportedInterfaceOrientations~ipad: iPad apps
    // that do not declare all four orientations can be rejected at upload (multitasking rule).
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .portrait }
    override var preferredInterfaceOrientationForPresentation: UIInterfaceOrientation { .portrait }

    /// (content bottom in CSS px or nil for "new page started", page overflows its viewport)
    var onContent: ((CGFloat?, Bool) -> Void)?

    private static let script: WKUserScript? = {
        guard let url = Bundle.main.url(forResource: "responsive-stage", withExtension: "js", subdirectory: "public/assets"),
              let source = try? String(contentsOf: url, encoding: .utf8) else { return nil }
        return WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true)
    }()

    override func webViewConfiguration(for instanceConfiguration: InstanceConfiguration) -> WKWebViewConfiguration {
        let configuration = super.webViewConfiguration(for: instanceConfiguration)
        if UIDevice.current.userInterfaceIdiom == .pad {
            // iPad defaults to desktop content mode, which ignores the viewport meta.
            configuration.defaultWebpagePreferences.preferredContentMode = .mobile
        }
        return configuration
    }

    // Capacitor replaces the configuration's userContentController after
    // webViewConfiguration(for:), so the script is added here, once the web view exists.
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        if UIDevice.current.userInterfaceIdiom == .pad, let controller = webView?.configuration.userContentController {
            if let script = Self.script { controller.addUserScript(script) }
            controller.add(self, name: "stageMeasure")
        }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "stageMeasure", let body = message.body as? [String: Any] else { return }
        if body["k"] as? String == "start" { onContent?(nil, false) }
        else if let h = body["h"] as? Double { onContent?(CGFloat(h), body["o"] as? Bool ?? false) }
    }

    /// Called by the container whenever the stage changes (rotation, split view).
    /// `scale` = native points per CSS px of the page (web view width / 430). Pages read it as
    /// window.__stage.ptPerCss to place native views over the web view (GC-99: PDF viewer).
    func refreshStageViewport(scale: CGFloat) {
        run("window.__stage && (window.__stage.ptPerCss = \(Double(scale)), window.__stage.apply())")
    }

    /// Asks the page to fill its frame colour and measure its content again.
    func requestMeasure() { run("window.__stage && window.__stage.report()") }

    private func run(_ js: String) { webView?.evaluateJavaScript(js, completionHandler: nil) }

    /// Colours of the rendered page's top and bottom edge (a real snapshot of what is on screen).
    func sampleEdges(_ completion: @escaping (UIColor, UIColor) -> Void) {
        guard let web = webView else { return }
        web.takeSnapshot(with: nil) { image, _ in
            guard let image = image, let top = image.stagePixel(atFraction: CGPoint(x: 0.5, y: 0)),
                  let bottom = image.stagePixel(atFraction: CGPoint(x: 0.5, y: 1)) else { return }
            completion(top, bottom)
        }
    }
}

extension UIImage {
    /// Colour of the pixel at a fractional position (0...1), clamped 2 px inside the image.
    func stagePixel(atFraction f: CGPoint) -> UIColor? {
        guard let cg = cgImage, cg.width > 4, cg.height > 4 else { return nil }
        let x = min(max(Int(CGFloat(cg.width) * f.x), 2), cg.width - 3)
        let y = min(max(Int(CGFloat(cg.height) * f.y), 2), cg.height - 3)
        var px = [UInt8](repeating: 0, count: 4)
        guard let ctx = CGContext(data: &px, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4,
                                  space: CGColorSpaceCreateDeviceRGB(),
                                  bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        ctx.draw(cg, in: CGRect(x: -x, y: -(cg.height - 1 - y), width: cg.width, height: cg.height))
        return UIColor(red: CGFloat(px[0]) / 255, green: CGFloat(px[1]) / 255, blue: CGFloat(px[2]) / 255, alpha: 1)
    }
}

extension UIColor {
    var stageIsDark: Bool {
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
        getRed(&r, green: &g, blue: &b, alpha: &a)
        return 0.299 * r + 0.587 * g + 0.114 * b < 0.55
    }
}

final class StageContainerViewController: UIViewController {
    private let child: UIViewController
    /// Width of the page viewport in CSS px: always a phone's portrait width.
    private let portraitWidth: CGFloat = 430
    /// Device turned (iPadOS 26+ no longer lets an app opt out of rotation): the portrait layout
    /// stays, in a centred column this wide as a fraction of the height.
    private let columnAspect: CGFloat = 0.75
    /// Height in CSS px the stage is cropped to (nil = use the whole safe area).
    private var croppedHeight: CGFloat?
    /// Set when a crop turned out wrong for this page (content overflowed afterwards).
    private var cropDisabled = false
    private var wasLandscape: Bool?
    // The strips above and below the web view, painted with the page's own edge colours.
    private let topBar = UIView()
    private let bottomBar = UIView()
    // Top-to-bottom gradient of the two edge colours: it also fills the empty sides of the column.
    private let backdrop = CAGradientLayer()
    private var topColor = UIColor(red: 0.102, green: 0.239, blue: 0.122, alpha: 1) // #1A3D1F until the page is sampled

    init(child: UIViewController) {
        self.child = child
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }

    // Portrait only on every device (Roy, 18.12): one uniform layout even when the device is turned.
    // Locked here, at runtime, and NOT by trimming UISupportedInterfaceOrientations~ipad: iPad apps
    // that do not declare all four orientations can be rejected at upload (multitasking rule).
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .portrait }
    override var preferredInterfaceOrientationForPresentation: UIInterfaceOrientation { .portrait }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = topColor
        backdrop.colors = [topColor.cgColor, topColor.cgColor]
        view.layer.insertSublayer(backdrop, at: 0)
        topBar.backgroundColor = topColor
        bottomBar.backgroundColor = topColor
        view.addSubview(topBar)
        view.addSubview(bottomBar)
        addChild(child)
        view.addSubview(child.view)
        child.didMove(toParent: self)
        (child as? StageBridgeViewController)?.onContent = { [weak self] bottom, overflow in
            self?.contentMeasured(bottom, overflow: overflow)
        }
    }

    // The status bar sits on the top strip, so its style follows that strip's colour.
    override var preferredStatusBarStyle: UIStatusBarStyle { topColor.stageIsDark ? .lightContent : .darkContent }

    private func columnWidth(for safe: CGRect) -> CGFloat {
        safe.width > safe.height ? min(safe.width, (safe.height * columnAspect).rounded()) : safe.width
    }

    private func scale(for safe: CGRect) -> CGFloat { columnWidth(for: safe) / portraitWidth }

    // nil = a new page started: back to the whole safe area. A number = the page's lowest
    // visible content (measured with the whole safe area as viewport): when it is shorter
    // than the viewport, the empty area under it is cropped (small margin kept) and the
    // stage is centred. Pages that fill the viewport, or are taller, keep the whole area and
    // scroll, so the width is always stretched exactly to the display.
    private func contentMeasured(_ bottom: CGFloat?, overflow: Bool) {
        let safe = view.safeAreaLayoutGuide.layoutFrame
        guard safe.width > 0, safe.height > 0 else { return }
        guard let b = bottom else { croppedHeight = nil; cropDisabled = false; relayout(); return }
        defer { scheduleColorSample() }
        if croppedHeight != nil {
            // Second measurement, taken with the cropped viewport: if the content no longer
            // fits, the crop was wrong for this page, so go back to the whole area (it scrolls).
            if overflow { cropDisabled = true; croppedHeight = nil; relayout() }
            return
        }
        guard !cropDisabled, !overflow else { return }
        let viewportHeight = safe.height / scale(for: safe)
        let h = max(viewportHeight * 0.55, b + 12)
        guard h < viewportHeight - 24 else { return }
        croppedHeight = h
        relayout()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.7) { [weak self] in
            (self?.child as? StageBridgeViewController)?.requestMeasure()
        }
    }

    private func relayout() {
        UIView.animate(withDuration: 0.25) {
            self.view.setNeedsLayout()
            self.view.layoutIfNeeded()
        }
    }

    // Paint the strips with what the page really shows at its top and bottom edge.
    private func scheduleColorSample() {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self] in
            (self?.child as? StageBridgeViewController)?.sampleEdges { top, bottom in
                DispatchQueue.main.async {
                    guard let self = self else { return }
                    self.topColor = top
                    self.backdrop.colors = [top.cgColor, bottom.cgColor]
                    UIView.animate(withDuration: 0.25) {
                        self.view.backgroundColor = top
                        self.topBar.backgroundColor = top
                        self.bottomBar.backgroundColor = bottom
                    }
                    self.setNeedsStatusBarAppearanceUpdate()
                }
            }
        }
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        backdrop.frame = view.bounds
        let safe = view.safeAreaLayoutGuide.layoutFrame
        guard safe.width > 0, safe.height > 0 else { return }
        let landscape = safe.width > safe.height
        if let was = wasLandscape, was != landscape {
            // Rotation: start again from the whole safe area and let the page re-measure.
            croppedHeight = nil
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { [weak self] in
                (self?.child as? StageBridgeViewController)?.requestMeasure()
            }
        }
        wasLandscape = landscape
        let s = scale(for: safe)
        var height = safe.height
        if let h = croppedHeight { height = min(safe.height, h * s) }
        let colW = columnWidth(for: safe)
        let frame = CGRect(x: safe.midX - colW / 2, y: safe.midY - height / 2, width: colW, height: height).integral
        child.view.frame = frame
        topBar.frame = CGRect(x: 0, y: 0, width: view.bounds.width, height: frame.minY)
        bottomBar.frame = CGRect(x: 0, y: frame.maxY, width: view.bounds.width, height: view.bounds.height - frame.maxY)
        (child as? StageBridgeViewController)?.refreshStageViewport(scale: frame.width / portraitWidth)
    }
}
