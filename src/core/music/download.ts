import {
  getMusicUrlInfo as getOnlineMusicUrlInfo,
  getPicUrl as getOnlinePicUrl,
  getLyricInfo as getOnlineLyricInfo,
} from './online'
import { buildLyricInfo, getCachedLyricInfo } from './utils'
import { getDownloadFilePath } from '@/core/download/utils'
import { readLyric, readPic } from '@/utils/localMediaMetadata'
import { parseLyric } from './local'

export const getMusicUrlInfo = async({ musicInfo, isRefresh, allowToggleSource = true, onToggleSource = () => {} }: {
  musicInfo: LX.Download.ListItem
  isRefresh: boolean
  onToggleSource?: (musicInfo?: LX.Music.MusicInfoOnline) => void
  allowToggleSource?: boolean
}): Promise<{ url: string, quality: LX.Quality | null }> => {
  if (!isRefresh) {
    const path = await getDownloadFilePath(musicInfo)
    if (path) return { url: path, quality: musicInfo.metadata.quality }
  }

  return getOnlineMusicUrlInfo({ musicInfo: musicInfo.metadata.musicInfo, isRefresh, onToggleSource, allowToggleSource })
}

export const getMusicUrl = async({ musicInfo, isRefresh, allowToggleSource = true, onToggleSource = () => {} }: {
  musicInfo: LX.Download.ListItem
  isRefresh: boolean
  onToggleSource?: (musicInfo?: LX.Music.MusicInfoOnline) => void
  allowToggleSource?: boolean
}): Promise<string> => {
  return getMusicUrlInfo({ musicInfo, isRefresh, onToggleSource, allowToggleSource }).then(({ url }) => url)
}

export const getPicUrl = async({ musicInfo, isRefresh, listId, onToggleSource = () => {} }: {
  musicInfo: LX.Download.ListItem
  isRefresh: boolean
  listId?: string | null
  onToggleSource?: (musicInfo?: LX.Music.MusicInfoOnline) => void
}): Promise<string> => {
  if (!isRefresh) {
    const path = await getDownloadFilePath(musicInfo)
    if (path) {
      let pic = await readPic(path).catch(() => null)
      if (pic) {
        if (pic.startsWith('/')) pic = `file://${pic}`
        return pic
      }
    }

    const onlineMusicInfo = musicInfo.metadata.musicInfo
    if (onlineMusicInfo.meta.picUrl) return onlineMusicInfo.meta.picUrl
  }

  return getOnlinePicUrl({ musicInfo: musicInfo.metadata.musicInfo, isRefresh, onToggleSource }).then((url) => {
    return url
  })
}

export const getLyricInfo = async({ musicInfo, isRefresh, onToggleSource = () => {} }: {
  musicInfo: LX.Download.ListItem
  isRefresh: boolean
  onToggleSource?: (musicInfo?: LX.Music.MusicInfoOnline) => void
}): Promise<LX.Player.LyricInfo> => {
  if (!isRefresh) {
    const lyricInfo = await getCachedLyricInfo(musicInfo.metadata.musicInfo)
    if (lyricInfo) return buildLyricInfo(lyricInfo)

    const path = await getDownloadFilePath(musicInfo)
    if (path) {
      const rawlrc = await readLyric(path).catch(() => null)
      if (rawlrc) {
        const parsed = parseLyric(rawlrc)
        if (parsed.lyric) return buildLyricInfo(parsed)
      }
    }
  }

  return getOnlineLyricInfo({
    musicInfo: musicInfo.metadata.musicInfo,
    isRefresh,
    onToggleSource,
  }).catch(async() => {
    const path = await getDownloadFilePath(musicInfo)
    if (path) {
      const rawlrc = await readLyric(path).catch(() => null)
      if (rawlrc) {
        const parsed = parseLyric(rawlrc)
        if (parsed.lyric) return buildLyricInfo(parsed)
      }
    }

    throw new Error('failed')
  })
}
