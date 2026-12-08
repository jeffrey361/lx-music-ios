import state from './state'
import { saveDownloadList } from '@/utils/data'

const notifyUpdate = (immediate = false) => {
  saveDownloadList(state.list, immediate)
  global.app_event.downloadListUpdate()
}

export default {
  setList(list: LX.Download.ListItem[], persist = false) {
    state.list = [...list]
    if (persist) saveDownloadList(state.list, true)
    global.app_event.downloadListUpdate()
  },
  addTasks(items: LX.Download.ListItem[], addLocationType: LX.AddMusicLocationType = 'top') {
    if (!items.length) return
    if (addLocationType == 'top') {
      state.list = [...items, ...state.list]
    } else {
      state.list = [...state.list, ...items]
    }
    notifyUpdate(true)
  },
  updateTask(id: string, patch: Partial<LX.Download.ListItem>, persistImmediate = false) {
    const idx = state.list.findIndex(item => item.id == id)
    if (idx < 0) return null
    const updated: LX.Download.ListItem = {
      ...state.list[idx],
      ...patch,
    }
    const nextList = [...state.list]
    nextList[idx] = updated
    state.list = nextList
    notifyUpdate(persistImmediate)
    return updated
  },
  updateTaskMetadata(id: string, patch: Partial<LX.Download.ListItem['metadata']>, persistImmediate = false) {
    const idx = state.list.findIndex(item => item.id == id)
    if (idx < 0) return null
    const target = state.list[idx]
    const updated: LX.Download.ListItem = {
      ...target,
      metadata: {
        ...target.metadata,
        ...patch,
      },
    }
    const nextList = [...state.list]
    nextList[idx] = updated
    state.list = nextList
    notifyUpdate(persistImmediate)
    return updated
  },
  removeTasks(ids: string[]) {
    if (!ids.length) return
    const idSet = new Set(ids)
    state.list = state.list.filter(item => !idSet.has(item.id))
    notifyUpdate(true)
  },
  clearCompleted() {
    state.list = state.list.filter(item => !item.isComplate)
    notifyUpdate(true)
  },
}
