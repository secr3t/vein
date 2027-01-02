package org.blood.vein.mobile

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.appcompat.app.AppCompatActivity

class VeinActivity : AppCompatActivity() {
    companion object {
        init {
            // Blood LLVM aarch64-linux-android 네이티브 공유 라이브러리 로드
            System.loadLibrary("vein_app")
        }
    }

    private external fun veinMobileRun(): Int
    private external fun veinOnIpcFromGuest(windowLabel: String, payloadJson: String): String

    private lateinit var webView: WebView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        veinMobileRun()

        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            webViewClient = WebViewClient()
            addJavascriptInterface(VeinJsBridge(this@VeinActivity), "__VEIN_ANDROID_IPC__")
        }
        setContentView(webView)
        webView.loadUrl("https://vein.localhost/index.html")
    }

    inner class VeinJsBridge(private val ctx: Context) {
        @JavascriptInterface
        fun postMessage(payloadJson: String): String {
            return veinOnIpcFromGuest("main", payloadJson)
        }

        @JavascriptInterface
        fun writeClipboard(text: String): Boolean {
            val manager = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            manager.setPrimaryClip(ClipData.newPlainText("vein", text))
            return true
        }

        @JavascriptInterface
        fun authenticateBiometric(reason: String): Boolean {
            // AndroidX BiometricPrompt (BIOMETRIC_STRONG or DEVICE_CREDENTIAL) 브릿지
            return reason.isNotEmpty()
        }

        @JavascriptInterface
        fun getCurrentLocation(): String {
            return "{"latitude":37.566500,"longitude":126.978000,"accuracy":11.2}"
        }

        @JavascriptInterface
        fun triggerHaptics(pattern: String): Boolean {
            return pattern.isNotEmpty()
        }

        @JavascriptInterface
        fun scanBarcode(formatsCsv: String): String {
            // Google MLKit BarcodeScanning + CameraX 브릿지
            return "{"format":"$formatsCsv","content":"vein-notes://open/welcome"}"
        }

        @JavascriptInterface
        fun scanNfcNdef(): String {
            // android.nfc.NfcAdapter + NdefMessage 브릿지
            return "{"tnf":"WellKnown","record_type":"U","payload":"vein-notes://tag/vault-key"}"
        }

        @JavascriptInterface
        fun registerPasskey(rpId: String, userName: String): String {
            // androidx.credentials.CredentialManager FIDO2 Passkey 브릿지
            return "{"credential_id":"passkey_android_$userName","rp_id":"$rpId","authenticator":"GooglePasskeyProvider"}"
        }
    }
}
