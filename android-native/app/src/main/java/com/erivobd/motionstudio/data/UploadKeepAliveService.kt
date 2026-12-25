package com.erivobd.motionstudio.data
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.IBinder
class UploadKeepAliveService:Service(){
 @Suppress("DEPRECATION")
 override fun onCreate(){super.onCreate();runCatching{val manager=getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager;if(Build.VERSION.SDK_INT>=Build.VERSION_CODES.O)manager.createNotificationChannel(NotificationChannel(CHANNEL_ID,"MotionStudio Upload",NotificationManager.IMPORTANCE_LOW));val builder=if(Build.VERSION.SDK_INT>=Build.VERSION_CODES.O)Notification.Builder(this,CHANNEL_ID) else Notification.Builder(this);startForeground(NOTIFICATION_ID,builder.setContentTitle("MotionStudio").setContentText("প্রজেক্ট ZIP আপলোড চলছে").setSmallIcon(android.R.drawable.stat_sys_upload).setOngoing(true).build())}.onFailure{stopSelf()}}
 override fun onStartCommand(intent:Intent?,flags:Int,startId:Int)=START_NOT_STICKY
 override fun onBind(intent:Intent?):IBinder?=null
 companion object{private const val CHANNEL_ID="motionstudio_upload";private const val NOTIFICATION_ID=2201;fun start(context:Context){runCatching{val i=Intent(context,UploadKeepAliveService::class.java);if(Build.VERSION.SDK_INT>=Build.VERSION_CODES.O)context.startForegroundService(i) else context.startService(i)}};fun stop(context:Context){runCatching{context.stopService(Intent(context,UploadKeepAliveService::class.java))}}}
}