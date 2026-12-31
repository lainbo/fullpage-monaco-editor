import './style.css'
import * as monaco from 'monaco-editor'

// 确保 Monaco 加载完成后初始化编辑器
window.onload = () => {
  // 1. 定义默认配置
  const defaultConfig: monaco.editor.IStandaloneEditorConstructionOptions = {
    language: 'plaintext',
    theme: 'vs', // 默认亮色主题
    fontSize: 20,
    wordWrap: 'on',
    automaticLayout: true, // 自动适应容器大小
    fontFamily: '"JetBrains Mono","HarmonyOS Sans SC","Cascadia Code","Consolas","Menlo","Twemoji Mozilla","monospace"',
    minimap: {
      enabled: true
    },
    scrollBeyondLastLine: true
  }

  // 定义差异编辑器特有的配置
  const defaultDiffConfig: monaco.editor.IDiffEditorOptions = {
    originalEditable: true, // 允许编辑原始文本
    renderSideBySide: true  // 并排显示
  }

  // 2. 读取 URL 参数
  const urlParams = new URLSearchParams(window.location.search)
  const urlConfig: Partial<monaco.editor.IStandaloneEditorConstructionOptions> = {} // 使用 Partial 允许部分覆盖
  const urlDiffConfig: Partial<monaco.editor.IDiffEditorOptions> = {} // diff编辑器配置

  // 保存language参数值，稍后会添加到URL末尾
  let languageValue = urlParams.get('language') || defaultConfig.language!.toString()
  // 先从URL中移除language参数（如果存在）
  urlParams.delete('language')

  // 检查editorType参数（控制是普通编辑器还是diff编辑器）
  let editorType = urlParams.get('editorType') || 'normal'
  if (editorType !== 'normal' && editorType !== 'diff') {
    editorType = 'normal' // 如果值无效，默认为普通编辑器
  }
  urlParams.delete('editorType') // 先移除，后面再添加到合适位置

  // 是否把编辑内容保存到 localStorage，刷新后恢复
  const persist = urlParams.get('persist') === 'true'

  // 确保关键参数始终在URL中
  let needsUrlUpdate = false;

  // 检查并设置theme参数
  if (urlParams.has('theme')) {
    const theme = urlParams.get('theme')
    if (theme === 'vs' || theme === 'vs-dark' || theme === 'hc-black' || theme === 'hc-light') {
      urlConfig.theme = theme
    }
  } else {
    urlParams.set('theme', defaultConfig.theme!.toString())
    needsUrlUpdate = true
  }

  // 检查并设置fontSize参数
  if (urlParams.has('fontSize')) {
    const fontSize = parseInt(urlParams.get('fontSize')!, 10)
    if (!isNaN(fontSize) && fontSize > 0) {
      urlConfig.fontSize = fontSize
    }
  } else {
    urlParams.set('fontSize', defaultConfig.fontSize!.toString())
    needsUrlUpdate = true
  }

  if (urlParams.has('wordWrap')) {
    const wordWrap = urlParams.get('wordWrap')
    if (wordWrap === 'on' || wordWrap === 'off' || wordWrap === 'wordWrapColumn' || wordWrap === 'bounded') {
      urlConfig.wordWrap = wordWrap as monaco.editor.IEditorOptions['wordWrap']
    }
  }

  if (urlParams.has('minimap')) {
    const minimap = urlParams.get('minimap')
    if (minimap === 'true' || minimap === 'false') {
      urlConfig.minimap = {
        enabled: minimap === 'true'
      }
    }
  }

  // 检查diff编辑器特有的参数
  if (urlParams.has('originalEditable')) {
    const originalEditable = urlParams.get('originalEditable')
    if (originalEditable === 'true' || originalEditable === 'false') {
      urlDiffConfig.originalEditable = originalEditable === 'true'
    }
  }

  if (urlParams.has('renderSideBySide')) {
    const renderSideBySide = urlParams.get('renderSideBySide')
    if (renderSideBySide === 'true' || renderSideBySide === 'false') {
      urlDiffConfig.renderSideBySide = renderSideBySide === 'true'
    }
  }

  // 添加editorType参数（放在中间）
  urlParams.set('editorType', editorType)

  // 设置language参数值（放在最后）
  urlParams.set('language', languageValue)
  urlConfig.language = languageValue
  
  // 如果需要更新URL，添加参数但不刷新页面
  if (needsUrlUpdate) {
    const newUrl = `${window.location.pathname}?${urlParams.toString()}${window.location.hash}`
    window.history.replaceState({}, '', newUrl)
  }

  // 3. 合并配置 (URL 参数优先)
  const finalConfig = { ...defaultConfig, ...urlConfig }
  const finalDiffConfig = { ...defaultDiffConfig, ...urlDiffConfig }

  // 4. 初始化 Monaco Editor
  const editorContainer = document.getElementById('editor-main')
  if (editorContainer) {
    // 保存默认标题
    const defaultTitle = document.title

    const updateTitle = (content: string) => {
      document.title = content.trim() ? content.substring(0, 30) : defaultTitle
    }

    const storageKey = (name: string) => `fullpage-monaco-editor:${name}`
    const loadContent = (key: string) => (persist ? localStorage.getItem(key) ?? '' : '')
    // 记录已经提示过超出容量的 key，内容一直超限时不会在每次停顿后重复弹窗
    const overQuotaKeys = new Set<string>()
    const saveContent = (key: string, content: string) => {
      try {
        localStorage.setItem(key, content)
        overQuotaKeys.delete(key)
      } catch {
        // setItem 只会因为超出容量而失败；删掉旧内容，避免刷新后恢复出过期的版本
        localStorage.removeItem(key)
        if (!overQuotaKeys.has(key)) {
          overQuotaKeys.add(key)
          alert('内容超过浏览器本地存储的容量上限，无法保存，刷新后不会恢复。')
        }
      }
    }

    // 内容停止变化 500ms 后才读取一次全文，大文本连续输入时不会每次按键都拷贝整篇内容
    const onContentSettled = (
      editor: monaco.editor.IStandaloneCodeEditor,
      handler: (content: string) => void
    ) => {
      let timer: number | undefined
      const flush = () => {
        clearTimeout(timer)
        timer = undefined
        handler(editor.getValue())
      }
      editor.onDidChangeModelContent(() => {
        clearTimeout(timer)
        timer = window.setTimeout(flush, 500)
      })
      if (persist) {
        // 刷新或关闭页面时，立即保存还在等待延迟的修改
        window.addEventListener('pagehide', () => {
          if (timer !== undefined) flush()
        })
      }
    }

    // 连续按两次 Esc 清空内容，清空操作可以撤销。
    // Monaco 用 Esc 关闭提示框、查找框或取消选区时会阻止事件冒泡，这些按键不会传到 window，也就不计入
    const clearOnDoubleEscape = (models: monaco.editor.ITextModel[]) => {
      let lastEscapeAt = -Infinity
      window.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || e.repeat) return
        if (e.timeStamp - lastEscapeAt > 500) {
          lastEscapeAt = e.timeStamp
          return
        }
        lastEscapeAt = -Infinity
        models.forEach((model) => {
          model.pushStackElement()
          model.pushEditOperations([], [{ range: model.getFullModelRange(), text: '' }], () => null)
          model.pushStackElement()
        })
      })
    }

    if (editorType === 'diff') {
      // 创建差异编辑器
      const diffEditor = monaco.editor.createDiffEditor(editorContainer, {
        ...finalConfig,
        ...finalDiffConfig
      })

      // 设置初始模型
      const originalKey = storageKey('diff-original')
      const modifiedKey = storageKey('diff-modified')
      const modifiedContent = loadContent(modifiedKey)
      const originalModel = monaco.editor.createModel(loadContent(originalKey), languageValue)
      const modifiedModel = monaco.editor.createModel(modifiedContent, languageValue)
      diffEditor.setModel({ original: originalModel, modified: modifiedModel })
      updateTitle(modifiedContent)
      clearOnDoubleEscape([originalModel, modifiedModel])

      // 监听配置变更
      const modifiedEditor = diffEditor.getModifiedEditor()
      modifiedEditor.onDidChangeConfiguration(() => {
        updateUrlParams(modifiedEditor, editorType, languageValue)
      })

      // 监听语言变更
      modifiedEditor.onDidChangeModelLanguage((e) => {
        updateUrlParamsLanguage(e.newLanguage)
      })

      // 监听内容变更以更新标题和保存内容
      onContentSettled(modifiedEditor, (content) => {
        updateTitle(content)
        if (persist) saveContent(modifiedKey, content)
      })
      if (persist) {
        onContentSettled(diffEditor.getOriginalEditor(), (content) => saveContent(originalKey, content))
      }
    } else {
      // 创建普通编辑器
      const key = storageKey('normal')
      const initialContent = loadContent(key)
      const model = monaco.editor.createModel(initialContent, languageValue)
      const editor = monaco.editor.create(editorContainer, { ...finalConfig, model })
      updateTitle(initialContent)
      clearOnDoubleEscape([model])

      // 监听配置变更
      editor.onDidChangeConfiguration(() => {
        const currentOptions = editor.getOptions()
        updateUrlParams(editor, editorType, languageValue, currentOptions)
      })

      // 监听语言变更
      editor.onDidChangeModelLanguage((e) => {
        updateUrlParamsLanguage(e.newLanguage)
      })

      // 监听内容变更以更新标题和保存内容
      onContentSettled(editor, (content) => {
        updateTitle(content)
        if (persist) saveContent(key, content)
      })
    }
  }
}

// 更新URL参数（除了language）
function updateUrlParams(
  editor: monaco.editor.IStandaloneCodeEditor,
  editorType: string,
  languageValue: string,
  currentOptions?: monaco.editor.IComputedEditorOptions
) {
  // 获取当前URL参数
  const params = new URLSearchParams(window.location.search)
  
  // 保存当前language参数，然后删除它，稍后会添加到末尾
  params.delete('language')
  params.delete('editorType')
  
  // 更新其他关键参数
  const theme = params.get('theme') || 'vs'
  params.set('theme', theme)
  
  if (currentOptions) {
    params.set('fontSize', currentOptions.get(monaco.editor.EditorOption.fontSize).toString())
    
    // 添加可选参数
    const defaultWordWrap = 'on'
    if (currentOptions.get(monaco.editor.EditorOption.wordWrap) !== defaultWordWrap) {
      params.set('wordWrap', currentOptions.get(monaco.editor.EditorOption.wordWrap).toString())
    }
    
    const defaultMinimapEnabled = true
    if (currentOptions.get(monaco.editor.EditorOption.minimap).enabled !== defaultMinimapEnabled) {
      params.set('minimap', currentOptions.get(monaco.editor.EditorOption.minimap).enabled.toString())
    }
  }
  
  // 添加editorType参数
  params.set('editorType', editorType)
  
  // 最后设置language参数（确保它在URL的最末尾）
  params.set('language', editor.getModel()?.getLanguageId() || languageValue)
  
  // 更新URL但不刷新页面
  const newUrl = `${window.location.pathname}?${params.toString()}${window.location.hash}`
  window.history.replaceState({}, '', newUrl)
}

// 更新URL中的language参数
function updateUrlParamsLanguage(newLanguage: string) {
  const params = new URLSearchParams(window.location.search)
  
  // 保存当前所有参数（除了language）
  const paramsObj: Record<string, string> = {}
  params.forEach((value, key) => {
    if (key !== 'language') {
      paramsObj[key] = value
    }
  })
  
  // 清空当前参数
  params.forEach((_, key) => {
    params.delete(key)
  })
  
  // 按原顺序添加回非language参数
  Object.keys(paramsObj).forEach(key => {
    params.set(key, paramsObj[key])
  })
  
  // 最后添加language参数
  params.set('language', newLanguage)
  
  // 更新URL但不刷新页面
  const newUrl = `${window.location.pathname}?${params.toString()}${window.location.hash}`
  window.history.replaceState({}, '', newUrl)
}
