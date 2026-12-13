const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('mystudyDesktop', {
  isDesktop: true,
  setFocusMode: enabled => ipcRenderer.invoke('focus:set', Boolean(enabled)),
  getFocusMode: () => ipcRenderer.invoke('focus:get'),
  openChatGpt: () => ipcRenderer.invoke('focus:chatgpt')
})
