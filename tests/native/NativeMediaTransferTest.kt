package expo.modules.viewstateimport
import java.io.File
import java.io.RandomAccessFile
import java.util.zip.ZipFile
fun main(args:Array<String>){
 val folder=File(args[0]).canonicalFile.apply{mkdirs()};val owner=File(folder,"owner").apply{mkdirs()}
 val media=File(owner,"properties/source/attachments/private-video.mp4").apply{parentFile.mkdirs()};val bytes=ByteArray(131072){(it%251).toByte()};"ftyp".toByteArray().copyInto(bytes,4);media.writeBytes(bytes)
 check(NativeMediaTransfer.ownedSource(owner,media.toURI().toString())==media.canonicalFile)
 fun rejects(work:()->Unit){check(runCatching(work).isFailure)}
 NativeMediaTransfer.requireExternalContent("com.viewstate","content","com.whatsapp.provider.Media")
 rejects{NativeMediaTransfer.requireExternalContent("com.viewstate","content","com.viewstate.FileSystemFileProvider")}
 rejects{NativeMediaTransfer.requireExternalContent("com.viewstate","file",null)}
 rejects{NativeMediaTransfer.ownedSource(File(folder,"other-owner"),media.toURI().toString())};rejects{NativeMediaTransfer.ownedSource(owner,"https://example.invalid/video.mp4")}
 val copy=File(owner,"properties/copied/attachments/video.mp4");NativeMediaTransfer.copy(media,copy,200000);check(copy.readBytes().contentEquals(bytes));check(media.exists())
 rejects{NativeMediaTransfer.copy(media,File(folder,"oversized.mp4"),1024)}
 val packageFile=File(folder,"native-package.zip");val progress=mutableListOf<String>();val text="استوديو للإيجار في السالمية ٤٠٠ دينار شهري"
 NativeMediaTransfer.prepare(packageFile,text,listOf(NativeMediaTransfer.Media(media,"video/mp4")),{false}){stage,_->progress.add(stage)}
 ZipFile(packageFile).use {zip->check(zip.getInputStream(zip.getEntry("property-preview.txt")).readBytes().toString(Charsets.UTF_8)==text);val entry=zip.getEntry("attachments/01-attachment.mp4");check(entry.method==0);check(zip.getInputStream(entry).readBytes().contentEquals(bytes));check(zip.getEntry("private-video.mp4")==null)}
 check("reading" in progress&&"packaging" in progress)
 var cancelled=false;val aborted=File(folder,"aborted.zip");rejects{NativeMediaTransfer.prepare(aborted,text,listOf(NativeMediaTransfer.Media(media,"video/mp4")),{cancelled}){stage,_->if(stage=="packaging")cancelled=true}}
 check(!aborted.exists());check(media.readBytes().contentEquals(bytes))
 rejects{NativeMediaTransfer.prepare(File(folder,"unsupported.zip"),text,listOf(NativeMediaTransfer.Media(media,"application/zip")),{false}){_,_->}}
 rejects{NativeMediaTransfer.prepare(File(folder,"many.zip"),text,List(21){NativeMediaTransfer.Media(media,"video/mp4")},{false}){_,_->}}
 val large=File(folder,"large.mp4");RandomAccessFile(large,"rw").use{it.setLength(51L*1024*1024)}
 rejects{NativeMediaTransfer.prepare(File(folder,"too-large.zip"),text,listOf(NativeMediaTransfer.Media(large,"video/mp4")),{false}){_,_->}}
 println("PASS: native ownership, bounded copy, exact ZIP bytes, UTF-8, STORED media, cancellation cleanup, source retention and format/count/size limits")
}
