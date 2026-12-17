package expo.modules.viewstateimport

import android.content.ComponentName
import android.content.ClipData
import android.content.Intent
import android.media.MediaMetadataRetriever
import android.graphics.Bitmap
import androidx.core.content.FileProvider
import expo.modules.kotlin.Promise
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.OpenableColumns
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import com.googlecode.tesseract.android.TessBaseAPI
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.UUID
import java.util.concurrent.Executors

/** Explicit Sharesheet payloads only. No notification/chat/contact permission. */
class ViewStateImportModule : Module() {
  private val gate = Any()
  private val executor = Executors.newSingleThreadExecutor()
  private val mediaExecutor = Executors.newSingleThreadExecutor()
  private val packageCancellation = ConcurrentHashMap<String, AtomicBoolean>()
  @Volatile private var activeOwner: String? = null
  private fun validateOwner(owner: String) { require(Regex("viewstate-(users|guests)/[0-9a-f-]{36}").matches(owner) || owner == "legacy") }
  private fun ownerRoot(owner:String):File { validateOwner(owner); require(owner != "legacy");return File(requireNotNull(appContext.reactContext).filesDir,owner).canonicalFile }
  private fun background(promise:Promise, media:Boolean=false, work:()->Any?) {
    try{ (if(media)mediaExecutor else executor).execute { try{promise.resolve(work())}catch(error:Exception){promise.reject("IMPORT_TRANSFER_FAILED",error.message,error)} } }catch(error:Exception){promise.reject("IMPORT_TRANSFER_FAILED",error.message,error)}
  }
  private fun root(): File = File(requireNotNull(appContext.reactContext).filesDir, "viewstate-incoming").apply { mkdirs() }
  private fun validateId(id: String) { require(Regex("[a-zA-Z0-9_-]{1,100}").matches(id)) }

  override fun definition() = ModuleDefinition {
    Name("ViewStateImport")
    Events("incomingShare", "incomingProgress", "sharePackageProgress")
    OnCreate { enqueue(appContext.currentActivity?.intent) }
    OnActivityEntersForeground { enqueue(appContext.currentActivity?.intent) }
    OnDestroy { executor.shutdown(); mediaExecutor.shutdown(); packageCancellation.values.forEach { it.set(true) } }
    OnNewIntent { intent ->
      if (intent.action == Intent.ACTION_SEND || intent.action == Intent.ACTION_SEND_MULTIPLE) {
        appContext.currentActivity?.intent = intent
        enqueue(intent)
      }
    }
    Function("setActiveOwner") { owner:String -> validateOwner(owner);activeOwner=owner }
    Function("releaseOwner") { owner:String -> if(activeOwner==owner)activeOwner=null }
    AsyncFunction("pending") { owner: String, promise:Promise ->
      validateOwner(owner)
      val currentIntent=appContext.currentActivity?.intent
      background(promise) { synchronized(gate) {
        capture(currentIntent, owner)
        root().listFiles()?.filter { it.isDirectory }?.sortedBy { it.name }?.mapNotNull { dir ->
          File(dir, "payload.json").takeIf { it.exists() }?.let { payload ->
            val json = JSONObject(payload.readText());val assigned=json.optString("owner", "")
            if(assigned.isNotEmpty()&&assigned!=owner)null else {
              if(assigned.isEmpty()){json.put("owner",owner);val claim=File(dir,"owner.tmp");claim.writeText(json.toString());check(claim.renameTo(payload))};json.toString()
            }
          }
        } ?: emptyList<String>()
      } }
    }
    AsyncFunction("stageToOwner") { delivery:String, owner:String, sourceUri:String, promise:Promise ->
      background(promise,true) { synchronized(gate) {
        validateId(delivery);val base=ownerRoot(owner);val dir=File(root(),delivery).canonicalFile
        val payload=JSONObject(File(dir,"payload.json").readText());require(payload.optString("owner")==owner){"MEDIA_OWNER_MISMATCH"}
        val files=payload.getJSONArray("files");var source:JSONObject?=null
        for(i in 0 until files.length())if(files.getJSONObject(i).getString("uri")==sourceUri)source=files.getJSONObject(i)
        val selected=requireNotNull(source){"IMPORT_SOURCE_MISSING"};val path=File(requireNotNull(Uri.parse(sourceUri).path)).canonicalFile
        require(Uri.parse(sourceUri).scheme=="file"&&path.parentFile==dir){"MEDIA_OWNER_MISMATCH"}
        val ext=NativeMediaTransfer.extensions.getValue(selected.getString("mimeType"));val index=selected.getInt("sourceIndex")
        val output=File(base,"properties/import-$delivery/attachments/$delivery-$index.$ext")
        NativeMediaTransfer.copy(path,output,if(ext=="zip")60L*1024*1024 else 50L*1024*1024);Uri.fromFile(output).toString()
      } }
    }
    AsyncFunction("copyOwnedMedia") { owner:String, scope:String, record:String, attachment:String, sourceUri:String, mime:String, promise:Promise ->
      background(promise,true) {
        validateId(record);validateId(attachment);require(scope in listOf("properties","requirements"));val base=ownerRoot(owner)
        val source=NativeMediaTransfer.ownedSource(base,sourceUri);val ext=NativeMediaTransfer.extensions.getValue(mime)
        val output=File(base,"$scope/$record/attachments/$attachment.$ext")
        NativeMediaTransfer.copy(source,output,if(ext=="zip")60L*1024*1024 else 50L*1024*1024);Uri.fromFile(output).toString()
      }
    }
    Function("cancelSharePackage") { operation:String -> packageCancellation[operation]?.set(true);Unit }
    AsyncFunction("prepareSharePackage") { owner:String, text:String, filesJson:String, operation:String, promise:Promise ->
      validateId(operation);val cancelled=AtomicBoolean(false);require(packageCancellation.putIfAbsent(operation,cancelled)==null){"SHARE_BUSY"}
      background(promise,true) {
        try {
          val base=ownerRoot(owner);val selected=JSONArray(filesJson);require(selected.length()<=20)
          val files=(0 until selected.length()).map { i -> val item=selected.getJSONObject(i);NativeMediaTransfer.Media(NativeMediaTransfer.ownedSource(base,item.getString("uri")),item.getString("mimeType")) }
          val folder=File(requireNotNull(appContext.reactContext).cacheDir,"$owner/property-share-packages").apply{mkdirs()}
          folder.listFiles()?.filter { it.name.matches(Regex("property-[0-9]{13}-[a-zA-Z0-9-]+\\.zip")) && System.currentTimeMillis()-it.lastModified()>3600000 }?.forEach { it.delete() }
          val output=File(folder,"property-"+System.currentTimeMillis()+"-"+UUID.randomUUID()+".zip")
          NativeMediaTransfer.prepare(output,text,files,{cancelled.get()}) { stage,percent -> sendEvent("sharePackageProgress",mapOf("operation" to operation,"stage" to stage,"percent" to percent)) }
          Uri.fromFile(output).toString()
        } finally { packageCancellation.remove(operation) }
      }
    }
    AsyncFunction("shareReviewedFiles") { owner:String, text:String, filesJson:String, promise:Promise ->
      try {
        val base=ownerRoot(owner);require(text.length<=40000);val selected=JSONArray(filesJson);require(selected.length() in 1..20)
        val context=requireNotNull(appContext.reactContext);val uris=ArrayList<Uri>();val mimes=mutableSetOf<String>()
        for(i in 0 until selected.length()){val item=selected.getJSONObject(i);val source=NativeMediaTransfer.ownedSource(base,item.getString("uri"));val mime=item.getString("mimeType");require(mime in NativeMediaTransfer.extensions&&!mime.contains("zip"));require(source.length()<=50L*1024*1024){"FILE_TOO_LARGE"};uris.add(FileProvider.getUriForFile(context,context.packageName+".viewstate.sharing",source));mimes.add(mime)}
        val intent=Intent(if(uris.size==1)Intent.ACTION_SEND else Intent.ACTION_SEND_MULTIPLE).apply {
          type=if(mimes.size==1)mimes.first() else "*/*";putExtra(Intent.EXTRA_TEXT,text)
          if(uris.size==1)putExtra(Intent.EXTRA_STREAM,uris[0]) else putParcelableArrayListExtra(Intent.EXTRA_STREAM,uris)
          clipData=ClipData.newUri(context.contentResolver,"Reviewed property media",uris[0]).apply{uris.drop(1).forEach{addItem(ClipData.Item(it))}}
          addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        val activity=requireNotNull(appContext.currentActivity)
        activity.runOnUiThread { try{activity.startActivity(Intent.createChooser(intent,"ViewState").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION).putExtra(Intent.EXTRA_EXCLUDE_COMPONENTS,arrayOf(ComponentName(context,activity.javaClass))));promise.resolve(null)}catch(error:Exception){promise.reject("SHARE_OPEN_FAILED",error.message,error)} }
      } catch(error:Exception){promise.reject("SHARE_OPEN_FAILED",error.message,error)}
    }
    AsyncFunction("videoThumbnail") { owner:String, uri:String, promise:Promise ->
      background(promise,true) {
        val source=NativeMediaTransfer.ownedSource(ownerRoot(owner),uri);val context=requireNotNull(appContext.reactContext)
        val hash=java.security.MessageDigest.getInstance("SHA-256").digest((source.path+source.length()+source.lastModified()).toByteArray()).joinToString(""){"%02x".format(it)}
        val output=File(context.cacheDir,"$owner/video-covers/$hash.jpg");output.parentFile?.mkdirs()
        if(!output.exists()){
          val retriever=MediaMetadataRetriever();try{retriever.setDataSource(source.path);val bitmap=if(android.os.Build.VERSION.SDK_INT>=27)retriever.getScaledFrameAtTime(0,MediaMetadataRetriever.OPTION_CLOSEST_SYNC,320,240) else if((retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toLongOrNull()?:0)*(retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toLongOrNull()?:0)<=2073600)retriever.getFrameAtTime(0,MediaMetadataRetriever.OPTION_CLOSEST_SYNC) else null;requireNotNull(bitmap);try{output.outputStream().use{bitmap.compress(Bitmap.CompressFormat.JPEG,80,it)}}finally{bitmap.recycle()}}finally{retriever.release()}
        };Uri.fromFile(output).toString()
      }
    }
    AsyncFunction("retryFailed") { id: String, owner: String ->
      synchronized(gate) {
        validateId(id)
        require(Regex("viewstate-(users|guests)/[0-9a-f-]{36}").matches(owner) || owner == "legacy")
        val dir = File(root(), id)
        val manifest = File(dir, "payload.json")
        val payload = JSONObject(manifest.readText())
        require(payload.optString("owner") == owner)
        val files = payload.getJSONArray("files")
        val retained=(0 until files.length()).map{File(requireNotNull(Uri.parse(files.getJSONObject(it).getString("uri")).path)).name}.toSet()
        dir.listFiles()?.filter{it.extension in NativeMediaTransfer.extensions.values && it.name !in retained}?.forEach{it.delete()}
        val failed = payload.optJSONArray("failures") ?: JSONArray()
        val remaining = JSONArray()
        for (i in 0 until failed.length()) {
          val f = failed.getJSONObject(i)
          val result = copyIncoming(dir, Uri.parse(f.getString("sourceUri")), f.getInt("index"))
          if (result.has("error")) remaining.put(result) else files.put(result)
        }
        payload.put("files", files).put("failures", remaining)
        val temporary = File(dir, "retry.tmp")
        temporary.writeText(payload.toString())
        check(temporary.renameTo(manifest))
        Unit
      }
      sendEvent("incomingShare", emptyMap<String, String>())
    }
    AsyncFunction("acknowledge") { id: String ->
      synchronized(gate) { validateId(id); File(root(), id).deleteRecursively(); Unit }
    }
    AsyncFunction("dismissCurrent") {
      synchronized(gate) {
        appContext.currentActivity?.intent?.let { if (it.action in listOf(Intent.ACTION_SEND, Intent.ACTION_SEND_MULTIPLE)) it.action = Intent.ACTION_MAIN }
        Unit
      }
    }
    AsyncFunction("recognize") { uri: String, ownerDirectory: String ->
      require(Regex("viewstate-(users|guests)/[0-9a-f-]{36}").matches(ownerDirectory))
      val context = requireNotNull(appContext.reactContext)
      val image = File(requireNotNull(Uri.parse(uri).path)).canonicalFile
      val owner = File(context.filesDir, ownerDirectory).canonicalFile
      require(Uri.parse(uri).scheme == "file" && image.path.startsWith(owner.path + File.separator))
      require(image.isFile && image.length() <= 20L * 1024 * 1024)
      val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      BitmapFactory.decodeFile(image.path, options)
      require(options.outWidth > 0 && options.outHeight > 0)
      var sample = 1
      while (options.outWidth / sample > 2400 || options.outHeight / sample > 2400) sample *= 2
      val bitmap = requireNotNull(BitmapFactory.decodeFile(image.path, BitmapFactory.Options().apply { inSampleSize = sample }))
      val base = File(context.filesDir, "viewstate-ocr")
      val data = File(base, "tessdata").apply { mkdirs() }
      for (lang in listOf("ara", "eng")) {
        val file = File(data, "$lang.traineddata")
        if (!file.exists()) {
          val temporary = File(data, "$lang.tmp")
          context.assets.open("viewstate-ocr/$lang.traineddata").use { input -> temporary.outputStream().use { input.copyTo(it) } }
          check(temporary.renameTo(file))
        }
      }
      val tess = TessBaseAPI()
      try {
        check(tess.init(base.absolutePath, "ara+eng"))
        tess.setImage(bitmap)
        mapOf("text" to tess.getUTF8Text().take(40000), "confidence" to tess.meanConfidence())
      } finally { tess.recycle(); bitmap.recycle() }
    }
  }

  private fun enqueue(intent: Intent?) {
    if (intent == null || intent.action !in listOf(Intent.ACTION_SEND, Intent.ACTION_SEND_MULTIPLE)) return
    try {
      val capturedOwner=activeOwner
      executor.execute {
        try { synchronized(gate) { capture(intent, capturedOwner) } } catch (_: Exception) { /* Retain the Activity intent for explicit retry. */ }
        try { sendEvent("incomingShare", emptyMap<String, String>()) } catch (_: Exception) { /* New JS context drains durable receipts. */ }
      }
    } catch (_: java.util.concurrent.RejectedExecutionException) { /* Module is being destroyed. */ }
  }

  @Suppress("DEPRECATION")
  private fun capture(intent: Intent?, ownerAtShare:String?=null) {
    if (intent == null || intent.action !in listOf(Intent.ACTION_SEND, Intent.ACTION_SEND_MULTIPLE)) return
    val context = requireNotNull(appContext.reactContext)
    val id = intent.getStringExtra("viewstate.deliveryId") ?: UUID.randomUUID().toString().also { intent.putExtra("viewstate.deliveryId", it) }
    validateId(id)
    val dir = File(root(), id).apply { mkdirs() }
    val manifest = File(dir, "payload.json")
    if (manifest.exists()) { intent.action = Intent.ACTION_MAIN; return }
    dir.listFiles()?.forEach { it.delete() }
    try {
      var text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString().orEmpty()
      require(text.length <= 40000)
      val uris = mutableListOf<Uri>()
      if (intent.action == Intent.ACTION_SEND_MULTIPLE) uris.addAll(intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM) ?: emptyList())
      else intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)?.let { uris.add(it) }
      intent.clipData?.let { clip -> for (i in 0 until clip.itemCount) clip.getItemAt(i).uri?.let { if (!uris.contains(it)) uris.add(it) } }
      require(uris.size <= 20)
      val files = JSONArray()
      val failures = JSONArray()
      for(uri in uris.filter{it.scheme in listOf("http","https")}){if(!text.contains(uri.toString()))text+="\n$uri"};require(text.length<=40000)
      fun persist(next:Int){
        val pending=JSONArray(failures.toString())
        for(index in next until uris.size)if(uris[index].scheme !in listOf("http","https"))pending.put(JSONObject().put("index",index).put("name","attachment "+(index+1)).put("error","COPY_PENDING").put("sourceUri",uris[index].toString()))
        val temp=File(dir,"payload.tmp")
        temp.writeText(JSONObject().put("id",id).put("text",text).put("files",files).put("failures",pending).apply{if(!ownerAtShare.isNullOrEmpty())put("owner",ownerAtShare)}.toString())
        check(temp.renameTo(manifest))
      }
      persist(0)
      for ((index, uri) in uris.withIndex()) {
        if (uri.scheme in listOf("http", "https")) {
          if (!text.contains(uri.toString())) text += "\n$uri"
          require(text.length <= 40000)
          continue
        }
        val result = copyIncoming(dir, uri, index, intent.type.orEmpty())
        if(result.has("error"))failures.put(result) else {
          val duplicate=(0 until files.length()).any{files.getJSONObject(it).optString("hash")==result.getString("hash")}
          if(duplicate)File(requireNotNull(Uri.parse(result.getString("uri")).path)).delete() else files.put(result)
        }
        persist(index+1)
      }
      require(text.isNotBlank() || files.length() > 0 || failures.length() > 0)
      persist(uris.size)
      intent.action = Intent.ACTION_MAIN
    } catch (error: Exception) { if(!manifest.exists())dir.deleteRecursively(); throw error }
  }
  private fun copyIncoming(dir: File, uri: Uri, index: Int, fallbackMime: String = ""): JSONObject {
    val context = requireNotNull(appContext.reactContext)
    var name = "attachment"
    var destination: File? = null
    try {
      NativeMediaTransfer.requireExternalContent(context.packageName,uri.scheme,uri.authority)
      context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
        if (cursor.moveToFirst()) name = cursor.getString(0)?.take(200) ?: name
      }
      val reported=context.contentResolver.getType(uri).orEmpty()
      val mime=if(reported in NativeMediaTransfer.extensions)reported else if(fallbackMime in NativeMediaTransfer.extensions)fallbackMime else NativeMediaTransfer.extensions.entries.firstOrNull{it.value==name.substringAfterLast('.',"").lowercase()}?.key.orEmpty()
      val extension = NativeMediaTransfer.extensions[mime]
      require(extension != null) { "UNSUPPORTED_FORMAT" }
      val file = File(dir, "${UUID.randomUUID()}.$extension")
      destination = file
      val existing = dir.listFiles()?.filter { it.extension in listOf("jpg", "png", "webp", "mp4", "mov", "pdf", "zip") }?.sumOf { it.length() } ?: 0L
      var size = 0L
      val digest = java.security.MessageDigest.getInstance("SHA-256")
      requireNotNull(context.contentResolver.openInputStream(uri)).use { input -> file.outputStream().use { out ->
        val buffer = ByteArray(65536)
        while (true) {
          val count = input.read(buffer); if (count < 0) break
          size += count
          require(size <= (if(extension=="zip")60L else 50L) * 1024 * 1024 && existing + size <= 150L * 1024 * 1024) { "FILE_TOO_LARGE" }
          digest.update(buffer, 0, count)
          out.write(buffer, 0, count)
          if(size % (1024*1024) < 65536)sendEvent("incomingProgress",mapOf("name" to name,"index" to index,"bytes" to size))
        }
      } }
      return JSONObject().put("uri", Uri.fromFile(file).toString()).put("name", name).put("mimeType", mime).put("sourceIndex", index).put("hash", digest.digest().joinToString("") { "%02x".format(it) })
    } catch (error: Exception) {
      destination?.delete()
      val code = error.message?.takeIf { it in listOf("UNSUPPORTED_FORMAT", "FILE_TOO_LARGE") } ?: "ACCESS_EXPIRED"
      return JSONObject().put("index", index).put("name", name).put("error", code).put("sourceUri", uri.toString())
    }
  }

}
