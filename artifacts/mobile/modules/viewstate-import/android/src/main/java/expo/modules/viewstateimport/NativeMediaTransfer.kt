package expo.modules.viewstateimport

import java.io.File
import java.net.URI
import java.util.zip.CRC32
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

/** Bounded background file work. No Android, account database, or publication dependency. */
internal object NativeMediaTransfer {
  val extensions = mapOf("image/jpeg" to "jpg", "image/png" to "png", "image/webp" to "webp", "video/mp4" to "mp4", "video/quicktime" to "mov", "application/pdf" to "pdf", "application/zip" to "zip", "application/x-zip-compressed" to "zip")
  fun requireExternalContent(appPackage:String,scheme:String?,authority:String?){require(scheme=="content" && authority!=appPackage && !authority.orEmpty().startsWith(appPackage+".")){"ACCESS_EXPIRED"}}
  data class Media(val file: File, val mime: String)
  fun ownedSource(root: File, uri: String): File {
    val parsed = URI(uri)
    require(parsed.scheme == "file" && parsed.query == null && parsed.fragment == null) { "MEDIA_OWNER_MISMATCH" }
    val source = File(parsed).canonicalFile
    require(source.path.startsWith(root.canonicalPath + File.separator + "properties" + File.separator) && source.parentFile?.name == "attachments" && source.isFile) { "MEDIA_OWNER_MISMATCH" }
    return source
  }
  fun copy(source: File, destination: File, maxBytes: Long) {
    require(source.isFile && source.length() <= maxBytes) { "FILE_TOO_LARGE" }
    if(source.canonicalFile==destination.canonicalFile)return
    fun digest(file:File):ByteArray{val hash=java.security.MessageDigest.getInstance("SHA-256");file.inputStream().use{input->val buffer=ByteArray(65536);while(true){val count=input.read(buffer);if(count<0)break;hash.update(buffer,0,count)}};return hash.digest()}
    if(destination.isFile&&destination.length()==source.length()&&digest(source).contentEquals(digest(destination)))return
    destination.parentFile?.mkdirs()
    val partial = File(destination.parentFile, destination.name + ".part")
    try {
      source.inputStream().use { input -> partial.outputStream().use { out ->
        val buffer=ByteArray(65536); var total=0L
        while(true){val count=input.read(buffer);if(count<0)break;total+=count;require(total<=maxBytes){"FILE_TOO_LARGE"};out.write(buffer,0,count)}
      } }
      check(partial.renameTo(destination)) { "LOCAL_COPY_FAILED" }
    } finally { partial.delete() }
  }
  fun prepare(output: File, text: String, files: List<Media>, cancelled: ()->Boolean, progress:(String,Int)->Unit) {
    require(text.length<=40000 && files.size<=20) { "PROPERTY_PACKAGE_TOO_LARGE" }
    fun checkCancel(){check(!cancelled()) { "PROPERTY_SHARE_CANCELLED" }}
    require(files.sumOf { it.file.length() }<=60L*1024*1024){"PROPERTY_PACKAGE_TOO_LARGE"}
    val crcValues=files.mapIndexed { index, media ->
      checkCancel();require(media.mime in extensions && !media.mime.contains("zip")){"UNSUPPORTED_FORMAT"}
      require(media.file.isFile && media.file.length()<=50L*1024*1024){"PROPERTY_PACKAGE_TOO_LARGE"}
      progress("reading",if(files.isEmpty())100 else index*100/files.size)
      val crc=CRC32();media.file.inputStream().use { input -> val buffer=ByteArray(65536);while(true){checkCancel();val count=input.read(buffer);if(count<0)break;crc.update(buffer,0,count)}};crc.value
    }
    val total=files.sumOf { it.file.length() }
    require(total<=60L*1024*1024){"PROPERTY_PACKAGE_TOO_LARGE"}
    output.parentFile?.mkdirs()
    try {
      ZipOutputStream(output.outputStream().buffered()).use { zip ->
        fun writeBytes(name:String,data:ByteArray){val crc=CRC32().apply{update(data)};val entry=ZipEntry(name).apply{method=ZipEntry.STORED;size=data.size.toLong();compressedSize=size;this.crc=crc.value};zip.putNextEntry(entry);zip.write(data);zip.closeEntry()}
        writeBytes("viewstate-package.json","{\"format\":\"viewstate-property\",\"version\":1}".toByteArray(Charsets.UTF_8))
        writeBytes("property-preview.txt",text.toByteArray(Charsets.UTF_8))
        var written=0L;var last=-1
        for((index,media)in files.withIndex()){
          checkCancel();val name="attachments/"+String.format(java.util.Locale.ROOT,"%02d",index+1)+"-attachment."+extensions.getValue(media.mime)
          val entry=ZipEntry(name).apply{method=ZipEntry.STORED;size=media.file.length();compressedSize=size;crc=crcValues[index]};zip.putNextEntry(entry)
          media.file.inputStream().use { input -> val buffer=ByteArray(65536);while(true){checkCancel();val count=input.read(buffer);if(count<0)break;written+=count;require(written<=60L*1024*1024){"PROPERTY_PACKAGE_TOO_LARGE"};zip.write(buffer,0,count);val percent=if(total==0L)100 else (written*100/total).toInt();if(percent!=last){last=percent;progress("packaging",percent)}} }
          zip.closeEntry()
        }
      }
      checkCancel();require(output.length()<=60L*1024*1024){"PROPERTY_PACKAGE_TOO_LARGE"}
    } catch(error:Throwable){output.delete();throw error}
  }
}
