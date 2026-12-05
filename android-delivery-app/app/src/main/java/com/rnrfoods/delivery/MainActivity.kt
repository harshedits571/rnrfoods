package com.rnrfoods.delivery

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlertDialog
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.net.http.SslError
import android.os.Bundle
import android.os.Message
import android.print.PrintAttributes
import android.print.PrintManager
import android.webkit.*
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var swipeRefresh: SwipeRefreshLayout

    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var pendingPermissionRequest: PermissionRequest? = null

    private val prefsName = "rnr_delivery_prefs"
    private val keyServerUrl = "server_url"

    private val cameraPermLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        val req = pendingPermissionRequest
        pendingPermissionRequest = null
        if (req != null) {
            if (granted) req.grant(req.resources) else req.deny()
        }
    }

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val cb = filePathCallback
        filePathCallback = null
        if (cb == null) return@registerForActivityResult

        val data = result.data
        val uris: Array<Uri>? = when {
            result.resultCode != RESULT_OK -> null
            data?.clipData != null -> {
                val count = data.clipData!!.itemCount
                Array(count) { i -> data.clipData!!.getItemAt(i).uri }
            }
            data?.data != null -> arrayOf(data.data!!)
            else -> null
        }
        cb.onReceiveValue(uris)
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        val rootLayout = findViewById<FrameLayout>(R.id.rootLayout)
        ViewCompat.setOnApplyWindowInsetsListener(rootLayout) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
        WindowInsetsControllerCompat(window, window.decorView).isAppearanceLightStatusBars = false

        swipeRefresh = findViewById(R.id.swipeRefresh)
        webView = findViewById(R.id.webView)

        val settings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.allowFileAccess = true
        settings.allowContentAccess = true
        settings.mediaPlaybackRequiresUserGesture = false
        settings.setSupportMultipleWindows(true)
        settings.javaScriptCanOpenWindowsAutomatically = true
        settings.cacheMode = WebSettings.LOAD_DEFAULT

        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true)

        webView.addJavascriptInterface(object {
            @JavascriptInterface
            fun printPage() {
                runOnUiThread { createWebPrintJob(webView) }
            }

            @JavascriptInterface
            fun changeServerUrl() {
                runOnUiThread { showServerUrlDialog() }
            }
        }, "RNRAndroid")

        webView.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                swipeRefresh.isRefreshing = false
                // Hook window.print() to Android's native PrintManager
                view?.evaluateJavascript(
                    "window.print = function() { if (window.RNRAndroid) window.RNRAndroid.printPage(); };",
                    null
                )
            }

            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val url = request?.url?.toString() ?: return false
                if (url.startsWith("tel:") ||
                    url.startsWith("mailto:") ||
                    url.startsWith("geo:") ||
                    url.startsWith("https://wa.me/") ||
                    url.startsWith("https://www.google.com/maps") ||
                    url.startsWith("https://maps.google.com")
                ) {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                    return true
                }
                return false
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                if (request?.isForMainFrame == true) {
                    swipeRefresh.isRefreshing = false
                    val failedUrl = request.url?.toString() ?: getSavedUrl()
                    val desc = error?.description?.toString() ?: "Unable to connect to server"
                    val html = """
                        <html>
                        <body style="font-family:sans-serif;background:#f7f7f8;color:#111;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;">
                          <div style="background:#fff;border:1px solid #e5e5e5;border-radius:20px;padding:24px;max-width:360px;width:100%;text-align:center;">
                            <h2 style="margin:0 0 8px;font-size:18px;">Cannot Connect to Delivery Server</h2>
                            <p style="margin:0 0 8px;font-size:13px;color:#666;">$desc</p>
                            <p style="margin:0 0 18px;font-size:12px;color:#888;word-break:break-all;">$failedUrl</p>
                            <button onclick="location.reload()" style="width:100%;padding:12px;background:#111;color:#fff;border:none;border-radius:12px;font-weight:700;font-size:14px;margin-bottom:10px;">Retry Connection</button>
                            <button onclick="if(window.RNRAndroid)window.RNRAndroid.changeServerUrl()" style="width:100%;padding:12px;background:#f3f3f5;color:#111;border:1px solid #ddd;border-radius:12px;font-weight:700;font-size:14px;">Change Server URL</button>
                          </div>
                        </body>
                        </html>
                    """.trimIndent()
                    view?.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
                }
            }

            @SuppressLint("WebViewClientOnReceivedSslError")
            override fun onReceivedSslError(
                view: WebView?,
                handler: SslErrorHandler?,
                error: SslError?
            ) {
                val host = Uri.parse(error?.url ?: "").host ?: ""
                val isLocalDev =
                    host == "localhost" ||
                    host == "127.0.0.1" ||
                    host.startsWith("192.168.") ||
                    host.startsWith("10.")
                if (isLocalDev) {
                    handler?.proceed()
                } else {
                    handler?.cancel()
                }
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest?) {
                if (request == null) return
                runOnUiThread {
                    val hasCam = ContextCompat.checkSelfPermission(
                        this@MainActivity,
                        Manifest.permission.CAMERA
                    ) == PackageManager.PERMISSION_GRANTED
                    if (hasCam) {
                        request.grant(request.resources)
                    } else {
                        pendingPermissionRequest = request
                        cameraPermLauncher.launch(Manifest.permission.CAMERA)
                    }
                }
            }

            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                this@MainActivity.filePathCallback?.onReceiveValue(null)
                this@MainActivity.filePathCallback = filePathCallback

                val intent = fileChooserParams?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                    type = "image/*"
                }
                return try {
                    fileChooserLauncher.launch(intent)
                    true
                } catch (_: Exception) {
                    this@MainActivity.filePathCallback = null
                    false
                }
            }

            // Support popup windows (e.g. printable GST invoices & QR labels)
            override fun onCreateWindow(
                view: WebView?,
                isDialog: Boolean,
                isUserGesture: Boolean,
                resultMsg: Message?
            ): Boolean {
                val popupWebView = WebView(this@MainActivity).apply {
                    settings.javaScriptEnabled = true
                }
                popupWebView.webViewClient = object : WebViewClient() {
                    override fun onPageFinished(v: WebView?, url: String?) {
                        v?.let { createWebPrintJob(it) }
                    }
                }
                val transport = resultMsg?.obj as? WebView.WebViewTransport
                transport?.webView = popupWebView
                resultMsg?.sendToTarget()
                return true
            }
        }

        swipeRefresh.setOnRefreshListener {
            webView.reload()
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    finish()
                }
            }
        })

        webView.loadUrl(getSavedUrl())
    }

    private fun getSavedUrl(): String {
        val prefs = getSharedPreferences(prefsName, Context.MODE_PRIVATE)
        val saved = prefs.getString(keyServerUrl, null)
        val defaultUrl = getString(R.string.admin_url)
        if (saved.isNullOrBlank()) return defaultUrl
        val host = Uri.parse(saved).host ?: ""
        val isOldLocalUrl =
            host == "localhost" ||
            host == "127.0.0.1" ||
            host.startsWith("192.168.") ||
            host.startsWith("10.")
        if (isOldLocalUrl) {
            prefs.edit().remove(keyServerUrl).apply()
            return defaultUrl
        }
        return saved
    }

    private fun showServerUrlDialog() {
        val input = EditText(this).apply {
            setText(getSavedUrl())
            setSingleLine()
        }
        AlertDialog.Builder(this)
            .setTitle("Delivery Server URL")
            .setView(input)
            .setPositiveButton("Save & Reload") { _, _ ->
                val url = input.text.toString().trim()
                if (url.startsWith("http")) {
                    getSharedPreferences(prefsName, Context.MODE_PRIVATE)
                        .edit()
                        .putString(keyServerUrl, url)
                        .apply()
                    webView.loadUrl(url)
                } else {
                    Toast.makeText(this, "Enter a valid http/https URL", Toast.LENGTH_SHORT).show()
                }
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun createWebPrintJob(webView: WebView) {
        val printManager = getSystemService(Context.PRINT_SERVICE) as PrintManager
        val jobName = "${getString(R.string.app_name)} Document"
        val printAdapter = webView.createPrintDocumentAdapter(jobName)
        printManager.print(jobName, printAdapter, PrintAttributes.Builder().build())
    }
}
