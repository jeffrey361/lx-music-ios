import { useEffect, useState } from 'react'
import state from './state'

export const useDownloadList = () => {
  const [list, setList] = useState<LX.Download.ListItem[]>(state.list)

  useEffect(() => {
    const handleUpdate = () => {
      setList([...state.list])
    }
    global.app_event.on('downloadListUpdate', handleUpdate)
    return () => {
      global.app_event.off('downloadListUpdate', handleUpdate)
    }
  }, [])

  return list
}
