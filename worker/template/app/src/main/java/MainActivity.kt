package __PACKAGE_ID__

import android.annotation.SuppressLint
import android.app.AlertDialog
import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.SharedPreferences
import android.net.Uri
import android.os.Bundle
import android.os.Environment
import android.text.Html
import android.text.method.LinkMovementMethod
import android.util.Log
import android.view.Menu
import android.view.MenuItem
import android.view.View
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.TextView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.appcompat.widget.Toolbar
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import java.io.File
import java.net.URL
import java.util.concurrent.Executors

class MainActivity : AppCompatActivity() {

    private lateinit var web: WebView
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var cameraUri: Uri? = null
    private var toolbar: Toolbar? = null

    private val sourceUrl = "__SOURCE_URL__"
    private val entryFile = "__ENTRY_FILE__"
    private val offlineUrl = "__OFFLINE_URL__"
    private val externalMode = "__EXTERNAL__"

    private val jsEnabled = __JS__
    private val domEnabled = __DOM__
    private val uploadsEnabled = __UPLOADS__
    private val downloadsEnabled = __DOWNLOADS__
    private val cameraEnabled = __CAMERA__
    private val locationEnabled = __LOCATION__
    private val offlineEnabled = __OFFLINE__
    private val backEnabled = __BACK__
    private val fullscreenEnabled = __FULLSCREEN__

    private val safeBrowsingKey = "__SAFE_BROWSING_KEY__"
    private val reportUrl = "__REPORT_URL__"
    private val blocklistUrl = "__BLOCKLIST_URL__"

    private val prefsName = "fabhub_prefs"
    private val keyFirstRun = "first_run_done"
    private val keyBlocked = "domain_blocked"

    private val fileChooser = registerForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        fileCallback?.onReceiveValue(if (uri != null) arrayOf(uri) else null)
        fileCallback = null
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (fullscreenEnabled) goFullscreen()

        setContentView(R.layout.activity_main)
        toolbar = findViewById(R.id.toolbar)
        toolbar?.let { setSupportActionBar(it) }

        web = findViewById(R.id.webview)

        configureWebSettings()
        configureWebViewClient()
        configureWebChromeClient()
        configureDownloadListener()

        checkBlocklist()
        maybeShowFirstRun()
        if (savedInstanceState == null) loadStart()
    }

    private fun configureWebSettings() {
        val s = web.settings
        s.javaScriptEnabled = jsEnabled
        s.domStorageEnabled = domEnabled
        s.allowFileAccess = false
        s.allowContentAccess = false
        s.setSupportMultipleWindows(false)
        s.javaScriptCanOpenWindowsAutomatically = false
        s.mediaPlaybackRequiresUserGesture = true
        if (domEnabled) {
            CookieManager.getInstance().setAcceptCookie(true)
        }
    }

    private fun configureWebViewClient() {
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url
                if (url.scheme == "http" || url.scheme == "https") {
                    if (isExternal(url.host)) {
                        openExternal(url)
                        return true
                    }
                    return false
                }
                return true
            }

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (request.isForMainFrame && offlineEnabled) showOffline()
            }

            override fun onPageFinished(view: WebView, url: String) {
                super.onPageFinished(view, url)
                checkSafeBrowsing(url)
            }
        }
    }

    private fun configureWebChromeClient() {
        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(view: WebView, cb: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                if (!uploadsEnabled) return false
                fileCallback?.onReceiveValue(null)
                fileCallback = cb
                return try {
                    fileChooser.launch("*/*")
                    true
                } catch (e: Exception) {
                    fileCallback = null
                    false
                }
            }

            override fun onPermissionRequest(request: PermissionRequest) {
                val needed = request.resources.any { it == PermissionRequest.RESOURCE_VIDEO_CAPTURE || it == PermissionRequest.RESOURCE_AUDIO_CAPTURE }
                if (needed && !hasPermission(android.Manifest.permission.CAMERA)) {
                    request.deny()
                    return
                }
                if (request.resources.any { it == PermissionRequest.RESOURCE_VIDEO_CAPTURE } && !cameraEnabled) {
                    request.deny()
                    return
                }
                request.grant(request.resources)
            }
        }
    }

    private fun configureDownloadListener() {
        if (!downloadsEnabled) return
        web.setDownloadListener { url, userAgent, contentDisposition, mimeType, _ ->
            try {
                val dm = getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
                val req = DownloadManager.Request(Uri.parse(url))
                req.setMimeType(mimeType)
                req.addRequestHeader("User-Agent", userAgent)
                val name = URLUtil.guessFileName(url, contentDisposition, mimeType)
                req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name)
                dm.enqueue(req)
            } catch (e: Exception) {
            }
        }
    }

    private fun loadStart() {
        if (sourceUrl.isNotEmpty()) {
            web.loadUrl(sourceUrl)
        } else {
            web.loadUrl("https://appassets.androidplatform.net/assets/" + entryFile)
        }
    }

    private fun showOffline() {
        if (offlineUrl.isNotEmpty()) web.loadUrl(offlineUrl)
        else web.loadData("<html><body style='font-family:sans-serif;text-align:center;padding:48px'><h3>Offline</h3><p>No internet connection.</p></body></html>", "text/html", "utf-8")
    }

    private fun isExternal(host: String): Boolean {
        if (externalMode == "webview") return false
        val base = if (sourceUrl.isNotEmpty()) Uri.parse(sourceUrl).host else null
        return base != null && host != base
    }

    private fun openExternal(url: Uri) {
        if (externalMode == "customtab") {
            val b = CustomTabsIntent.Builder().build()
            b.launchUrl(this, url)
        } else {
            startActivity(Intent(Intent.ACTION_VIEW, url))
        }
    }

    private fun hasPermission(p: String): Boolean = ContextCompat.checkSelfPermission(this, p) == PackageManager.PERMISSION_GRANTED

    private fun goFullscreen() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        val c = WindowInsetsControllerCompat(window, window.decorView)
        c.hide(WindowInsetsCompat.Type.systemBars())
        c.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (backEnabled && web.canGoBack()) {
            web.goBack()
        } else {
            super.onBackPressed()
        }
    }

    override fun onDestroy() {
        fileCallback?.onReceiveValue(null)
        web.destroy()
        super.onDestroy()
    }

    private fun maybeShowFirstRun() {
        val prefs = getSharedPreferences(prefsName, MODE_PRIVATE)
        if (prefs.getBoolean(keyFirstRun, false)) return

        val domain = extractDomain(sourceUrl)
        if (domain.isEmpty()) return

        val msg = getString(R.string.first_run_notice, domain)
        AlertDialog.Builder(this)
            .setTitle(R.string.first_run_title)
            .setMessage(Html.fromHtml(msg, Html.FROM_HTML_MODE_LEGACY))
            .setPositiveButton(android.R.string.ok) { _, _ ->
                prefs.edit().putBoolean(keyFirstRun, true).apply()
            }
            .setCancelable(false)
            .show()
    }

    private fun checkBlocklist() {
        if (blocklistUrl.isEmpty()) return
        Executors.newSingleThreadExecutor().execute {
            try {
                val url = URL(blocklistUrl)
                val conn = url.openConnection()
                conn.connectTimeout = 5000
                conn.readTimeout = 5000
                val input = conn.getInputStream().bufferedReader().readText()
                val domain = extractDomain(sourceUrl)
                if (domain.isNotEmpty() && input.lines().any { it.trim() == domain }) {
                    runOnUiThread { showBlocked() }
                }
            } catch (e: Exception) {
                Log.w("FabHub", "Blocklist check failed", e)
            }
        }
    }

    private fun showBlocked() {
        val prefs = getSharedPreferences(prefsName, MODE_PRIVATE)
        prefs.edit().putBoolean(keyBlocked, true).apply()

        AlertDialog.Builder(this)
            .setTitle(R.string.blocked_title)
            .setMessage(R.string.blocked_message)
            .setPositiveButton(android.R.string.ok) { _, _ -> finish() }
            .setCancelable(false)
            .show()
    }

    private fun checkSafeBrowsing(url: String) {
        if (safeBrowsingKey.isEmpty() || safeBrowsingKey == "__SAFE_BROWSING_KEY__") return
        Executors.newSingleThreadExecutor().execute {
            try {
                val u = URL(url)
                val host = u.host
                val apiUrl = "https://safebrowsing.googleapis.com/v4/threatMatches:find?key=$safeBrowsingKey"
                val body = """{"client":{"clientId":"fabhub","clientVersion":"1.0"},"threatInfo":{"threatTypes":["MALWARE","SOCIAL_ENGINEERING","UNWANTED_SOFTWARE","POTENTIALLY_HARMFUL_APPLICATION"],"platformTypes":["ANY_PLATFORM"],"threatEntryTypes":["URL"],"threatEntries":[{"url":"$url"}]}}""".trimIndent()

                val conn = URL(apiUrl).openConnection() as java.net.HttpURLConnection
                conn.requestMethod = "POST"
                conn.doOutput = true
                conn.setRequestProperty("Content-Type", "application/json")
                conn.connectTimeout = 5000
                conn.readTimeout = 5000
                conn.outputStream.write(body.toByteArray())

                val responseCode = conn.responseCode
                val resp = if (responseCode == 200) {
                    conn.inputStream.bufferedReader().readText()
                } else {
                    conn.errorStream?.bufferedReader()?.readText() ?: ""
                }

                if (resp.contains("matches")) {
                    runOnUiThread { showSafeBrowsingWarning(host) }
                }
            } catch (e: Exception) {
                Log.w("FabHub", "Safe Browsing check failed", e)
            }
        }
    }

    private fun showSafeBrowsingWarning(host: String) {
        AlertDialog.Builder(this)
            .setTitle(R.string.safe_browsing_title)
            .setMessage(getString(R.string.safe_browsing_message, host))
            .setPositiveButton(R.string.continue_anyway) { _, _ -> }
            .setNegativeButton(R.string.leave_app) { _, _ -> finish() }
            .show()
    }

    private fun extractDomain(url: String): String {
        return try {
            URL(url).host
        } catch (e: Exception) {
            ""
        }
    }

    override fun onCreateOptionsMenu(menu: Menu): Boolean {
        menuInflater.inflate(R.menu.main_menu, menu)
        val domain = extractDomain(sourceUrl)
        menu.findItem(R.id.menu_domain)?.title = getString(R.string.menu_domain, domain)
        val prefs = getSharedPreferences(prefsName, MODE_PRIVATE)
        menu.findItem(R.id.menu_report)?.isVisible = !prefs.getBoolean(keyBlocked, false)
        return true
    }

    override fun onOptionsItemSelected(item: MenuItem): Boolean {
        return when (item.itemId) {
            R.id.menu_about -> {
                showAbout()
                true
            }
            R.id.menu_report -> {
                reportDomain()
                true
            }
            else -> super.onOptionsItemSelected(item)
        }
    }

    private fun showAbout() {
        val domain = extractDomain(sourceUrl)
        val versionName = BuildConfig.VERSION_NAME
        val msg = getString(R.string.about_message, domain, versionName, packageName)
        val view = TextView(this).apply {
            text = Html.fromHtml(msg, Html.FROM_HTML_MODE_LEGACY)
            movementMethod = LinkMovementMethod.getInstance()
            setPadding(48, 24, 48, 24)
        }
        AlertDialog.Builder(this)
            .setTitle(R.string.about_title)
            .setView(view)
            .setPositiveButton(android.R.string.ok, null)
            .show()
    }

    private fun reportDomain() {
        val domain = extractDomain(sourceUrl)
        if (domain.isEmpty() || reportUrl.isEmpty() || reportUrl == "__REPORT_URL__") return

        AlertDialog.Builder(this)
            .setTitle(R.string.report_title)
            .setMessage(getString(R.string.report_message, domain))
            .setPositiveButton(R.string.report_confirm) { _, _ ->
                Executors.newSingleThreadExecutor().execute {
                    try {
                        val u = URL(reportUrl + "?domain=" + Uri.encode(domain))
                        val conn = u.openConnection()
                        conn.connectTimeout = 5000
                        conn.readTimeout = 5000
                        conn.getInputStream().close()
                        runOnUiThread { showBlocked() }
                    } catch (e: Exception) {
                        Log.w("FabHub", "Report failed", e)
                    }
                }
            }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
    }
}