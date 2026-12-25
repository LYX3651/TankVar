# 坦克大战 V0.1.0

俯视角迷宫坦克对战：1 名玩家对 1–7 个 AI。支持 Android 12+ 和 iOS/iPadOS 18+。

## 安装

- **Android**：安装 `dist/TankVar-v0.1.0.apk`。
- **iOS**：在 GitHub 仓库的 Actions 页面下载 `TankVar-v0.1.0-unsigned-ipa`。IPA 未签名，需要用 AltStore、Sideloadly 或 TrollStore 等工具签名后安装。

## 玩法

- 左摇杆：内圈不动，中圈一段速度，外圈二段速度。
- 右摇杆：圆内只瞄准，手指拖到圆外连续射击。
- 炮弹撞墙反弹，打到自己也会阵亡。每局限时 3 分钟，超时判平局。
- 阵亡后可以观战、原地复活、角落复活或重开。

## 背景音乐

在设置里导入 mp3 / wav / m4a，或粘贴 B 站视频链接提取音频（需要联网）。提取的音频请仅供个人使用。

## 开发

```
node tools/test.js            # 逻辑测试
node tools/winrate.js 100     # 各难度胜率模拟
bash tools/build_apk.sh       # 编译 APK（需要 .tools 下的 JDK 17 和 Android SDK 35）
```

游戏逻辑在 `web/`，`android/` 和 `ios/` 是 WebView 外壳。坦克、图标和音效均由代码生成，不含第三方素材。
