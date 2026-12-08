import { Platform } from 'react-native'
import { Buffer } from '@craftzdog/react-native-buffer'
import iconv from 'iconv-lite'
import downloadState from '@/store/download/state'
import downloadActions from '@/store/download/action'
import settingState from '@/store/setting/state'
import {
  getMusicUrl as getOnlineMusicUrl,
  getPicUrl as getOnlinePicUrl,
  getLyricInfo as getOnlineLyricInfo,
} from '@/core/music/online'
import {
  copyFile,
  downloadFile,
  existsFile,
  mkdir,
  stopDownload,
  temporaryDirectoryPath,
  unlink,
  writeFile,
} from '@/utils/fs'
import { writeLyric, writeMetadata, writePic } from '@/utils/localMediaMetadata'
import { buildLyrics } from '@/utils/lrcTools'
import { sizeFormate } from '@/utils/common'
import { log } from '@/utils/log'
import {
  buildBaseFileName,
  ensureDownloadDir,
  getDownloadSavePath,
  joinPath,
} from './utils'

interface RunningJob {
  jobId: number | null
  cancelled: boolean
  tempFiles: string[]
}

const runningJobs = new Map<string, RunningJob>()

const getTempDir = async(): Promise<string> => {
  const dir = `${temporaryDirectoryPath.replace(/\/$/, '')}/lx_download`
  const exist = await existsFile(dir).catch(() => false)
  if (!exist) await mkdir(dir)
  return dir
}

const cleanupTempFiles = async(files: string[]) => {
  for (const f of files) {
    await unlink(f).catch(() => {})
  }
}

const isCancelled = (taskId: string): boolean => {
  const job = runningJobs.get(taskId)
  return !job || job.cancelled
}

const writeSeparateLrcFile = async(
  saveDir: string,
  baseName: string,
  lrcContent: string,
  format: LX.AppSetting['download.lrcFormat'],
) => {
  const lrcPath = joinPath(saveDir, `${baseName}.lrc`)
  if (format == 'gbk') {
    const encoded = Buffer.from(iconv.encode(lrcContent, 'gbk')).toString('base64')
    await writeFile(lrcPath, encoded, 'base64')
  } else {
    await writeFile(lrcPath, lrcContent, 'utf8')
  }
}

const processMetadataAndAssets = async(
  task: LX.Download.ListItem,
  audioPath: string,
  saveDir: string,
  tempDir: string,
  job: RunningJob,
) => {
  const musicInfo = task.metadata.musicInfo
  const isEmbedPic = settingState.setting['download.isEmbedPic']
  const isEmbedLyric = settingState.setting['download.isEmbedLyric']
  const isDownloadLrc = settingState.setting['download.isDownloadLrc']

  // 1. 写入基础元数据（Android 写入音频标签，iOS 写入目标文件旁路元数据）
  try {
    await writeMetadata(audioPath, {
      name: musicInfo.name,
      singer: musicInfo.singer,
      albumName: musicInfo.meta.albumName ?? '',
    })
  } catch (err: any) {
    log.warn(`[download] writeMetadata failed (${musicInfo.name}): ${err?.message ?? err}`)
  }

  if (isCancelled(task.id)) return

  // 2. 下载并写入封面
  if (isEmbedPic) {
    try {
      const picUrl = await getOnlinePicUrl({
        musicInfo,
        isRefresh: false,
        allowToggleSource: settingState.setting['download.isUseOtherSource'],
      })
      if (picUrl && /^https?:\/\//i.test(picUrl) && !isCancelled(task.id)) {
        const tempPicPath = `${tempDir}/pic_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.jpg`
        job.tempFiles.push(tempPicPath)
        const picRes = await downloadFile(picUrl, tempPicPath, {
          connectionTimeout: 15000,
          readTimeout: 20000,
        }).promise
        if (picRes.statusCode >= 200 && picRes.statusCode < 300 && picRes.bytesWritten > 0 && !isCancelled(task.id)) {
          await writePic(audioPath, tempPicPath)
        }
      }
    } catch (err: any) {
      log.warn(`[download] embed pic failed (${musicInfo.name}): ${err?.message ?? err}`)
    }
  }

  if (isCancelled(task.id)) return

  // 3. 获取歌词：内嵌/旁路歌词 & 导出独立 .lrc
  if (isEmbedLyric || isDownloadLrc) {
    try {
      const lyricInfo = await getOnlineLyricInfo({
        musicInfo,
        isRefresh: false,
        allowToggleSource: settingState.setting['download.isUseOtherSource'],
      })
      const rawLrc = lyricInfo.rawlrcInfo ?? lyricInfo
      if (rawLrc.lyric && !isCancelled(task.id)) {
        if (isEmbedLyric) {
          const embedLrc = buildLyrics(
            rawLrc,
            settingState.setting['download.isEmbedLyricLx'],
            settingState.setting['download.isEmbedLyricT'],
            settingState.setting['download.isEmbedLyricR'],
          )
          if (embedLrc) {
            await writeLyric(audioPath, embedLrc).catch((err: any) => {
              log.warn(`[download] writeLyric failed (${musicInfo.name}): ${err?.message ?? err}`)
            })
          }
        }
        if (isDownloadLrc) {
          const fileLrc = buildLyrics(
            rawLrc,
            settingState.setting['download.isDownloadLxLrc'],
            settingState.setting['download.isDownloadTLrc'],
            settingState.setting['download.isDownloadRLrc'],
          )
          if (fileLrc) {
            const baseName = buildBaseFileName(musicInfo)
            await writeSeparateLrcFile(saveDir, baseName, fileLrc, settingState.setting['download.lrcFormat']).catch((err: any) => {
              log.warn(`[download] write lrc file failed (${musicInfo.name}): ${err?.message ?? err}`)
            })
          }
        }
      }
    } catch (err: any) {
      log.warn(`[download] fetch lyric failed (${musicInfo.name}): ${err?.message ?? err}`)
    }
  }
}

const downloadUrlToFile = async(
  taskId: string,
  url: string,
  tempPath: string,
  job: RunningJob,
): Promise<{ statusCode: number, bytesWritten: number }> => {
  let lastReportTime = Date.now()
  let lastBytes = 0

  const taskHandle = downloadFile(url, tempPath, {
    background: Platform.OS == 'ios',
    discretionary: false,
    connectionTimeout: 20000,
    readTimeout: 30000,
    progressInterval: 350,
    begin: (res) => {
      if (isCancelled(taskId)) return
      downloadActions.updateTask(taskId, {
        total: res.contentLength > 0 ? res.contentLength : 0,
        statusText: global.i18n.t('download_status_downloading'),
      })
    },
    progress: (res) => {
      if (isCancelled(taskId)) return
      const now = Date.now()
      const elapsedSec = Math.max((now - lastReportTime) / 1000, 0.1)
      const deltaBytes = Math.max(res.bytesWritten - lastBytes, 0)
      const speedBytes = deltaBytes / elapsedSec
      lastReportTime = now
      lastBytes = res.bytesWritten

      const total = res.contentLength > 0 ? res.contentLength : 0
      const progress = total > 0 ? Math.min(99, Number(((res.bytesWritten / total) * 100).toFixed(1))) : 0
      const speed = `${sizeFormate(speedBytes)}/s`

      downloadActions.updateTask(taskId, {
        downloaded: res.bytesWritten,
        total,
        progress,
        speed,
        statusText: `${progress}% · ${speed}`,
      })
    },
  })

  job.jobId = taskHandle.jobId
  const result = await taskHandle.promise
  job.jobId = null
  return result
}

const runSingleTask = async(taskId: string) => {
  const task = downloadState.list.find(item => item.id == taskId)
  if (!task || task.isComplate) return

  const job: RunningJob = {
    jobId: null,
    cancelled: false,
    tempFiles: [],
  }
  runningJobs.set(taskId, job)

  try {
    downloadActions.updateTask(taskId, {
      status: 'run',
      statusText: global.i18n.t('download_status_preparing'),
      speed: '',
    })

    const saveDir = getDownloadSavePath()
    await ensureDownloadDir(saveDir)
    if (isCancelled(taskId)) return

    const targetPath = joinPath(saveDir, task.metadata.fileName)
    downloadActions.updateTaskMetadata(taskId, { filePath: targetPath })

    // 跳过已存在文件
    if (settingState.setting['download.skipExistFile']) {
      const existed = await existsFile(targetPath).catch(() => false)
      if (existed) {
        downloadActions.updateTask(taskId, {
          isComplate: true,
          status: 'completed',
          progress: 100,
          speed: '',
          statusText: global.i18n.t('download_status_completed_skip'),
        }, true)
        return
      }
    }

    // 获取音乐链接
    downloadActions.updateTask(taskId, {
      statusText: global.i18n.t('download_status_getting_url'),
    })
    const allowToggleSource = settingState.setting['download.isUseOtherSource']
    let url = await getOnlineMusicUrl({
      musicInfo: task.metadata.musicInfo,
      quality: task.metadata.quality,
      isRefresh: false,
      allowToggleSource,
    })
    if (isCancelled(taskId)) return
    downloadActions.updateTaskMetadata(taskId, { url })

    const tempDir = await getTempDir()
    const safeTempName = `dl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${task.metadata.ext}`
    const tempAudioPath = `${tempDir}/${safeTempName}`
    job.tempFiles.push(tempAudioPath)

    // 下载音频（首次失败且可能为缓存链接过期时自动刷新链接重试一次）
    let dlResult = await downloadUrlToFile(taskId, url, tempAudioPath, job)
    if (isCancelled(taskId)) return

    if (dlResult.statusCode < 200 || dlResult.statusCode >= 300 || dlResult.bytesWritten <= 0) {
      await unlink(tempAudioPath).catch(() => {})
      downloadActions.updateTask(taskId, {
        statusText: global.i18n.t('download_status_refreshing_url'),
      })
      url = await getOnlineMusicUrl({
        musicInfo: task.metadata.musicInfo,
        quality: task.metadata.quality,
        isRefresh: true,
        allowToggleSource,
      })
      if (isCancelled(taskId)) return
      downloadActions.updateTaskMetadata(taskId, { url })
      dlResult = await downloadUrlToFile(taskId, url, tempAudioPath, job)
      if (isCancelled(taskId)) return
    }

    if (dlResult.statusCode < 200 || dlResult.statusCode >= 300 || dlResult.bytesWritten <= 0) {
      throw new Error(`HTTP ${dlResult.statusCode}`)
    }

    downloadActions.updateTask(taskId, {
      progress: 99,
      speed: '',
      downloaded: dlResult.bytesWritten,
      total: dlResult.bytesWritten,
      statusText: global.i18n.t('download_status_writing_meta'),
    })

    if (Platform.OS != 'ios') {
      // Android：原地写入 ID3/FLAC 标签与封面后再流式复制到目标目录
      await processMetadataAndAssets(task, tempAudioPath, saveDir, tempDir, job)
      if (isCancelled(taskId)) return
    }

    // 流式复制到目标目录并校验落盘成功
    const existedTarget = await existsFile(targetPath).catch(() => false)
    if (existedTarget) {
      await unlink(targetPath).catch(() => {})
    }
    await copyFile(tempAudioPath, targetPath)
    const saved = await existsFile(targetPath).catch(() => false)
    if (!saved) {
      throw new Error('保存文件到目标目录失败，请检查存储权限或目录路径')
    }

    if (Platform.OS == 'ios') {
      // iOS：LocalMediaMetadata 按最终音频文件路径写 sidecar（.lxmeta.json / .lxcover.* / .lrc），必须在复制到 targetPath 后执行
      await processMetadataAndAssets(task, targetPath, saveDir, tempDir, job)
      if (isCancelled(taskId)) return
    }

    downloadActions.updateTask(taskId, {
      isComplate: true,
      status: 'completed',
      progress: 100,
      speed: '',
      downloaded: dlResult.bytesWritten,
      total: dlResult.bytesWritten,
      statusText: global.i18n.t('download_status_completed'),
    }, true)
  } catch (err: any) {
    if (isCancelled(taskId)) return
    const message = err?.message || global.i18n.t('download_status_error')
    log.error(`[download] task failed (${task.metadata.fileName}): ${message}`)
    downloadActions.updateTask(taskId, {
      status: 'error',
      speed: '',
      statusText: `${global.i18n.t('download_status_error')}: ${message}`,
    }, true)
  } finally {
    await cleanupTempFiles(job.tempFiles)
    runningJobs.delete(taskId)
    scheduleDownloadQueue()
  }
}

export const scheduleDownloadQueue = () => {
  const maxNum = Math.max(1, Math.min(6, Number(settingState.setting['download.maxDownloadNum']) || 3))
  if (runningJobs.size >= maxNum) return

  for (const item of downloadState.list) {
    if (runningJobs.size >= maxNum) break
    if (item.isComplate) continue
    if (item.status != 'waiting') continue
    if (runningJobs.has(item.id)) continue
    void runSingleTask(item.id)
  }
}

export const cancelRunningTask = (taskId: string) => {
  const job = runningJobs.get(taskId)
  if (!job) return
  job.cancelled = true
  if (job.jobId != null) {
    try {
      stopDownload(job.jobId)
    } catch {}
    job.jobId = null
  }
}

export const cancelAllRunningTasks = () => {
  for (const taskId of Array.from(runningJobs.keys())) {
    cancelRunningTask(taskId)
  }
}
