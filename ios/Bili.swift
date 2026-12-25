import Foundation

/// 从 B站公开接口下载视频的音频流（DASH 音轨，AAC/m4a）
enum Bili {
    private static let agent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    private static let maxBytes = 60 * 1024 * 1024

    struct Failure: LocalizedError {
        let errorDescription: String?
        init(_ message: String) { errorDescription = message }
    }

    static func download(_ input: String, to file: URL) async throws -> String {
        var bvid = find("BV[0-9A-Za-z]{10}", input)
        if bvid == nil, let link = find("https?://b23\\.tv/[0-9A-Za-z]+", input), let url = URL(string: link) {
            // URLSession 会自动跟随短链跳转
            let (_, response) = try await URLSession.shared.data(for: request(url))
            bvid = find("BV[0-9A-Za-z]{10}", response.url?.absoluteString ?? "")
        }
        guard let bvid else { throw Failure("没有找到 BV 号") }

        // 不带访客 cookie 时接口返回 412
        let finger = try await api("https://api.bilibili.com/x/frontend/finger/spi", cookie: nil)
        let cookie = "buvid3=\(finger["b_3"] as? String ?? ""); buvid4=\(finger["b_4"] as? String ?? "")"

        let view = try await api("https://api.bilibili.com/x/web-interface/view?bvid=\(bvid)", cookie: cookie)
        guard let title = view["title"] as? String, let cid = view["cid"] as? Int else { throw Failure("读取视频信息失败") }
        let play = try await api("https://api.bilibili.com/x/player/playurl?bvid=\(bvid)&cid=\(cid)&fnval=16", cookie: cookie)
        guard let dash = play["dash"] as? [String: Any], let track = (dash["audio"] as? [[String: Any]])?.first,
              let base = track["baseUrl"] as? String else { throw Failure("该视频没有可提取的音频") }

        // 部分 CDN 节点会拒绝请求，逐个尝试
        for address in [base] + (track["backupUrl"] as? [String] ?? []) {
            guard let url = URL(string: address) else { continue }
            var req = request(url, cookie: cookie, referer: "https://www.bilibili.com/video/\(bvid)")
            req.setValue("bytes=0-", forHTTPHeaderField: "Range")
            guard let (temp, response) = try? await URLSession.shared.download(for: req),
                  let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode) else { continue }
            let size = (try FileManager.default.attributesOfItem(atPath: temp.path)[.size] as? Int) ?? 0
            guard size <= maxBytes else { throw Failure("音频超过 60MB") }
            try? FileManager.default.removeItem(at: file)
            try FileManager.default.moveItem(at: temp, to: file)
            return title
        }
        throw Failure("音频下载失败")
    }

    private static func find(_ pattern: String, _ text: String) -> String? {
        text.range(of: pattern, options: .regularExpression).map { String(text[$0]) }
    }

    private static func request(_ url: URL, cookie: String? = nil, referer: String = "https://www.bilibili.com/") -> URLRequest {
        var req = URLRequest(url: url, timeoutInterval: 30)
        req.setValue(agent, forHTTPHeaderField: "User-Agent")
        req.setValue(referer, forHTTPHeaderField: "Referer")
        if let cookie {
            req.httpShouldHandleCookies = false
            req.setValue(cookie, forHTTPHeaderField: "Cookie")
        }
        return req
    }

    private static func api(_ address: String, cookie: String?) async throws -> [String: Any] {
        let (data, _) = try await URLSession.shared.data(for: request(URL(string: address)!, cookie: cookie))
        guard let json = try JSONSerialization.jsonObject(with: data) as? [String: Any], let code = json["code"] as? Int else {
            throw Failure("接口返回错误")
        }
        guard code == 0, let body = json["data"] as? [String: Any] else {
            throw Failure(json["message"] as? String ?? "接口返回错误")
        }
        return body
    }
}
