import { memo, useRef, useState } from 'react'
import { Platform, StyleSheet, View } from 'react-native'
import Section from '../../components/Section'
import SubTitle from '../../components/SubTitle'
import CheckBoxItem from '../../components/CheckBoxItem'
import Button from '../../components/Button'
import CheckBox from '@/components/common/CheckBox'
import Text from '@/components/common/Text'
import ChoosePath, { type ChoosePathType } from '@/components/common/ChoosePath'
import { useSettingValue } from '@/store/setting/hook'
import { useTheme } from '@/store/theme/hook'
import { updateSetting } from '@/core/common'
import { useI18n } from '@/lang'
import { getDisplayDownloadPath } from '@/core/download'
import { isManagedFolderSupported } from '@/utils/fs'
import { createStyle } from '@/utils/tools'

const FILE_NAME_FORMATS: Array<LX.AppSetting['download.fileName']> = [
  '歌名 - 歌手',
  '歌手 - 歌名',
  '歌名',
]

const DOWNLOAD_QUALITY_OPTIONS: Array<{
  id: LX.AppSetting['download.quality']
  labelKey: 'download_modal_quality_highest' | 'download_modal_quality_flac24bit' | 'download_modal_quality_flac' | 'download_modal_quality_320k' | 'download_modal_quality_128k'
}> = [
  { id: 'highest', labelKey: 'download_modal_quality_highest' },
  { id: 'flac24bit', labelKey: 'download_modal_quality_flac24bit' },
  { id: 'flac', labelKey: 'download_modal_quality_flac' },
  { id: '320k', labelKey: 'download_modal_quality_320k' },
  { id: '128k', labelKey: 'download_modal_quality_128k' },
]

const MAX_DOWNLOAD_NUMS = [1, 2, 3, 4, 5, 6]

const LRC_FORMATS: Array<{ id: LX.AppSetting['download.lrcFormat'], label: string }> = [
  { id: 'utf8', label: 'UTF-8' },
  { id: 'gbk', label: 'GBK' },
]

const SavePathSetting = memo(() => {
  const t = useI18n()
  const theme = useTheme()
  const savePath = useSettingValue('download.savePath')
  const choosePathRef = useRef<ChoosePathType>(null)
  const [mountedPicker, setMountedPicker] = useState(false)

  const isIOS = Platform.OS == 'ios'
  const canChooseFolder = !isIOS && isManagedFolderSupported
  const displayPath = getDisplayDownloadPath(savePath)

  const handleSelectDir = () => {
    const open = () => {
      choosePathRef.current?.show({
        title: t('setting_download_save_path_dialog_title'),
        dirOnly: true,
      })
    }
    if (mountedPicker) {
      open()
    } else {
      setMountedPicker(true)
      requestAnimationFrame(open)
    }
  }

  const handleConfirmPath = (path: string) => {
    updateSetting({ 'download.savePath': path })
  }

  const handleReset = () => {
    updateSetting({ 'download.savePath': '' })
  }

  return (
    <SubTitle title={t('setting_download_save_path')}>
      <Text size={13} color={theme['c-font-label']} style={styles.pathText}>{displayPath}</Text>
      {isIOS ? (
        <Text size={12} color={theme['c-350']} style={styles.tipText}>{t('setting_download_ios_path_tip')}</Text>
      ) : null}
      {canChooseFolder ? (
        <View style={styles.btnRow}>
          <Button onPress={handleSelectDir}>{t('setting_download_save_path_select')}</Button>
          {savePath ? (
            <Button onPress={handleReset}>{t('setting_download_save_path_reset')}</Button>
          ) : null}
        </View>
      ) : null}
      {canChooseFolder && mountedPicker ? <ChoosePath ref={choosePathRef} onConfirm={handleConfirmPath} /> : null}
    </SubTitle>
  )
})

const QualitySetting = memo(() => {
  const t = useI18n()
  const current = useSettingValue('download.quality')
  return (
    <SubTitle title={t('setting_download_quality')}>
      <View style={plainStyles.row}>
        {DOWNLOAD_QUALITY_OPTIONS.map(item => (
          <CheckBox
            key={item.id}
            marginRight={12}
            check={current == item.id}
            label={t(item.labelKey)}
            onChange={() => { updateSetting({ 'download.quality': item.id }) }}
            need
          />
        ))}
      </View>
    </SubTitle>
  )
})

const FileNameSetting = memo(() => {
  const t = useI18n()
  const current = useSettingValue('download.fileName')
  return (
    <SubTitle title={t('setting_download_file_name')}>
      <View style={plainStyles.row}>
        {FILE_NAME_FORMATS.map(fmt => (
          <CheckBox
            key={fmt}
            marginRight={12}
            check={current == fmt}
            label={fmt}
            onChange={() => { updateSetting({ 'download.fileName': fmt }) }}
            need
          />
        ))}
      </View>
    </SubTitle>
  )
})

const MaxNumSetting = memo(() => {
  const t = useI18n()
  const maxNum = useSettingValue('download.maxDownloadNum')
  return (
    <SubTitle title={t('setting_download_max_num')}>
      <View style={plainStyles.row}>
        {MAX_DOWNLOAD_NUMS.map(num => (
          <CheckBox
            key={num}
            marginRight={12}
            check={maxNum == num}
            label={String(num)}
            onChange={() => { updateSetting({ 'download.maxDownloadNum': num }) }}
            need
          />
        ))}
      </View>
    </SubTitle>
  )
})

const LrcFormatSetting = memo(() => {
  const t = useI18n()
  const isDownloadLrc = useSettingValue('download.isDownloadLrc')
  const lrcFormat = useSettingValue('download.lrcFormat')
  if (!isDownloadLrc) return null
  return (
    <SubTitle title={t('setting_download_lrc_format')}>
      <View style={plainStyles.row}>
        {LRC_FORMATS.map(item => (
          <CheckBox
            key={item.id}
            marginRight={12}
            check={lrcFormat == item.id}
            label={item.label}
            onChange={() => { updateSetting({ 'download.lrcFormat': item.id }) }}
            need
          />
        ))}
      </View>
    </SubTitle>
  )
})

export default memo(() => {
  const t = useI18n()
  const skipExist = useSettingValue('download.skipExistFile')
  const useOtherSource = useSettingValue('download.isUseOtherSource')
  const playLocalDownloaded = useSettingValue('download.isPlayLocalDownloaded')
  const isEmbedPic = useSettingValue('download.isEmbedPic')
  const isEmbedLyric = useSettingValue('download.isEmbedLyric')
  const isEmbedLyricT = useSettingValue('download.isEmbedLyricT')
  const isEmbedLyricR = useSettingValue('download.isEmbedLyricR')
  const isEmbedLyricLx = useSettingValue('download.isEmbedLyricLx')
  const isDownloadLrc = useSettingValue('download.isDownloadLrc')
  const isDownloadTLrc = useSettingValue('download.isDownloadTLrc')
  const isDownloadRLrc = useSettingValue('download.isDownloadRLrc')
  const isDownloadLxLrc = useSettingValue('download.isDownloadLxLrc')

  return (
    <Section title={t('setting_download')}>
      <SavePathSetting />
      <QualitySetting />
      <FileNameSetting />
      <MaxNumSetting />

      <View style={styles.checkItem}>
        <CheckBoxItem
          check={skipExist}
          label={t('setting_download_skip_exist')}
          onChange={val => { updateSetting({ 'download.skipExistFile': val }) }}
        />
      </View>
      <View style={styles.checkItem}>
        <CheckBoxItem
          check={useOtherSource}
          label={t('setting_download_use_other_source')}
          onChange={val => { updateSetting({ 'download.isUseOtherSource': val }) }}
        />
      </View>
      <View style={styles.checkItem}>
        <CheckBoxItem
          check={playLocalDownloaded}
          label={t('setting_download_play_local')}
          onChange={val => { updateSetting({ 'download.isPlayLocalDownloaded': val }) }}
        />
      </View>

      <View style={styles.checkItem}>
        <CheckBoxItem
          check={isEmbedPic}
          label={t('setting_download_embed_pic')}
          onChange={val => { updateSetting({ 'download.isEmbedPic': val }) }}
        />
      </View>
      <View style={styles.checkItem}>
        <CheckBoxItem
          check={isEmbedLyric}
          label={t('setting_download_embed_lyric')}
          onChange={val => { updateSetting({ 'download.isEmbedLyric': val }) }}
        />
      </View>
      {isEmbedLyric ? (
        <View style={styles.subCheckGroup}>
          <CheckBoxItem
            check={isEmbedLyricT}
            label={t('setting_download_embed_lyric_t')}
            onChange={val => { updateSetting({ 'download.isEmbedLyricT': val }) }}
          />
          <CheckBoxItem
            check={isEmbedLyricR}
            label={t('setting_download_embed_lyric_r')}
            onChange={val => { updateSetting({ 'download.isEmbedLyricR': val }) }}
          />
          <CheckBoxItem
            check={isEmbedLyricLx}
            label={t('setting_download_embed_lyric_lx')}
            onChange={val => { updateSetting({ 'download.isEmbedLyricLx': val }) }}
          />
        </View>
      ) : null}

      <View style={styles.checkItem}>
        <CheckBoxItem
          check={isDownloadLrc}
          label={t('setting_download_lrc')}
          onChange={val => { updateSetting({ 'download.isDownloadLrc': val }) }}
        />
      </View>
      <LrcFormatSetting />
      {isDownloadLrc ? (
        <View style={styles.subCheckGroup}>
          <CheckBoxItem
            check={isDownloadTLrc}
            label={t('setting_download_lrc_t')}
            onChange={val => { updateSetting({ 'download.isDownloadTLrc': val }) }}
          />
          <CheckBoxItem
            check={isDownloadRLrc}
            label={t('setting_download_lrc_r')}
            onChange={val => { updateSetting({ 'download.isDownloadRLrc': val }) }}
          />
          <CheckBoxItem
            check={isDownloadLxLrc}
            label={t('setting_download_lrc_lx')}
            onChange={val => { updateSetting({ 'download.isDownloadLxLrc': val }) }}
          />
        </View>
      ) : null}
    </Section>
  )
})

const styles = createStyle({
  pathText: {
    marginBottom: 6,
  },
  tipText: {
    marginBottom: 8,
    lineHeight: 18,
  },
  btnRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  checkItem: {
    marginTop: 5,
  },
  subCheckGroup: {
    paddingLeft: 20,
    marginTop: 4,
    gap: 4,
  },
})

const plainStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
})
