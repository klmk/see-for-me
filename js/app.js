/**
 * 看见 - AI视障生活助手
 * 主应用逻辑
 * 
 * 模块：
 * 1. App - 应用初始化与路由
 * 2. Camera - 摄像头与拍照
 * 3. Vision - AI 视觉识别
 * 4. Speech - 语音交互
 * 5. Color - 颜色识别
 * 6. Light - 光线检测
 * 7. Settings - 设置管理
 * 8. Utils - 工具函数
 */

// ============================================
// 工具函数
// ============================================
const Utils = {
  /**
   * 显示 Toast 提示
   */
  showToast(message, duration = 2500) {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), duration);
  },

  /**
   * 显示/隐藏加载遮罩
   */
  showLoading(text = '正在识别中，请稍候...') {
    const overlay = document.getElementById('loading-overlay');
    document.getElementById('loading-text').textContent = text;
    overlay.style.display = 'flex';
  },

  hideLoading() {
    document.getElementById('loading-overlay').style.display = 'none';
  },

  /**
   * 图片文件转 base64
   */
  fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  },

  /**
   * 压缩图片（限制最大尺寸）
   */
  compressImage(base64, maxSize = 1280) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let { width, height } = img;

        if (width > maxSize || height > maxSize) {
          if (width > height) {
            height = (height / width) * maxSize;
            width = maxSize;
          } else {
            width = (width / height) * maxSize;
            height = maxSize;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.src = base64;
    });
  },

  /**
   * 复制文本到剪贴板
   */
  async copyToClipboard(text) {
    try {
      await navigator.clipboard.writeText(text);
      this.showToast('已复制到剪贴板');
    } catch {
      // 降级方案
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      this.showToast('已复制到剪贴板');
    }
  },

  /**
   * 触觉反馈
   */
  vibrate(pattern = 50) {
    if (navigator.vibrate) {
      navigator.vibrate(pattern);
    }
  }
};

// ============================================
// 设置管理
// ============================================
const Settings = {
  defaults: {
    apiProvider: 'siliconflow',
    apiKey: '',
    apiBaseUrl: 'https://api.siliconflow.cn/v1',
    apiModel: 'Qwen/Qwen2.5-VL-7B-Instruct',
    speechRate: 1.0,
    autoSpeak: true,
    voiceName: '',
    fontSize: 'medium',
    highContrast: false,
    emergencyName: '',
    emergencyPhone: ''
  },

  providerConfigs: {
    siliconflow: {
      baseUrl: 'https://api.siliconflow.cn/v1',
      model: 'Qwen/Qwen2.5-VL-7B-Instruct',
      name: '硅基流动'
    },
    openai: {
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      name: 'OpenAI'
    },
    deepseek: {
      baseUrl: 'https://api.deepseek.com/v1',
      model: 'deepseek-chat',
      name: 'DeepSeek'
    },
    qwen: {
      baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      model: 'qwen-vl-max',
      name: '通义千问'
    },
    custom: {
      baseUrl: '',
      model: '',
      name: '自定义'
    }
  },

  init() {
    // 加载设置
    const saved = JSON.parse(localStorage.getItem('see-for-me-settings') || '{}');
    this.data = { ...this.defaults, ...saved };

    // 应用字体大小
    document.body.classList.remove('font-small', 'font-medium', 'font-large', 'font-xlarge');
    document.body.classList.add(`font-${this.data.fontSize}`);

    // 应用高对比度
    if (this.data.highContrast) {
      document.body.classList.add('high-contrast');
    }

    // 更新字体大小标签
    const labels = { small: 'A', medium: 'A+', large: 'A++', xlarge: 'A+++' };
    document.getElementById('font-size-label').textContent = labels[this.data.fontSize];
  },

  save() {
    localStorage.setItem('see-for-me-settings', JSON.stringify(this.data));
  },

  get(key) {
    return this.data[key];
  },

  set(key, value) {
    this.data[key] = value;
    this.save();
  },

  getApiConfig() {
    return {
      baseUrl: this.data.apiBaseUrl,
      apiKey: this.data.apiKey,
      model: this.data.apiModel
    };
  }
};

// ============================================
// 语音交互模块
// ============================================
const Speech = {
  synth: window.speechSynthesis,
  recognition: null,
  voices: [],

  init() {
    // 加载语音列表
    const loadVoices = () => {
      this.voices = this.synth.getVoices().filter(v => v.lang.startsWith('zh'));
      if (this.voices.length === 0) {
        this.voices = this.synth.getVoices();
      }
      this.updateVoiceSelect();
    };

    if (this.synth.onvoiceschanged !== undefined) {
      this.synth.onvoiceschanged = loadVoices;
    }
    loadVoices();

    // 初始化语音识别
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition) {
      this.recognition = new SpeechRecognition();
      this.recognition.lang = 'zh-CN';
      this.recognition.continuous = false;
      this.recognition.interimResults = false;
      this.recognition.maxAlternatives = 3;
    }
  },

  updateVoiceSelect() {
    const select = document.getElementById('voice-select');
    if (!select) return;
    select.innerHTML = '';

    const defaultOpt = document.createElement('option');
    defaultOpt.value = '';
    defaultOpt.textContent = '默认语音';
    select.appendChild(defaultOpt);

    this.voices.forEach(voice => {
      const opt = document.createElement('option');
      opt.value = voice.name;
      opt.textContent = `${voice.name} (${voice.lang})`;
      if (voice.name === Settings.get('voiceName')) {
        opt.selected = true;
      }
      select.appendChild(opt);
    });
  },

  /**
   * 朗读文本
   */
  speak(text, callback) {
    if (!this.synth) return;

    // 停止当前朗读
    this.synth.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'zh-CN';
    utterance.rate = Settings.get('speechRate');
    utterance.pitch = 1;

    // 选择语音
    const voiceName = Settings.get('voiceName');
    if (voiceName) {
      const voice = this.voices.find(v => v.name === voiceName);
      if (voice) utterance.voice = voice;
    }

    if (callback) utterance.onend = callback;
    utterance.onerror = () => {};

    this.synth.speak(utterance);
  },

  /**
   * 停止朗读
   */
  stopSpeaking() {
    if (this.synth) this.synth.cancel();
  },

  /**
   * 开始语音识别
   * 返回 Promise<string>
   */
  startListening() {
    return new Promise((resolve, reject) => {
      if (!this.recognition) {
        reject(new Error('您的浏览器不支持语音识别'));
        return;
      }

      this.recognition.onresult = (event) => {
        const results = event.results[0];
        resolve(results[0].transcript);
      };

      this.recognition.onerror = (event) => {
        reject(new Error(event.error));
      };

      this.recognition.start();
    });
  },

  /**
   * 检查语音识别是否可用
   */
  isRecognitionAvailable() {
    return !!this.recognition;
  }
};

// ============================================
// AI 视觉识别模块
// ============================================
const Vision = {
  /**
   * 调用 AI 视觉 API
   */
  async callVisionAPI(base64Image, prompt) {
    const config = Settings.getApiConfig();

    if (!config.apiKey) {
      throw new Error('请先在设置中配置 API Key');
    }

    const messages = [{
      role: 'user',
      content: [
        {
          type: 'image_url',
          image_url: {
            url: base64Image
          }
        },
        {
          type: 'text',
          text: prompt
        }
      ]
    }];

    const response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${config.apiKey}`
      },
      body: JSON.stringify({
        model: config.model,
        messages: messages,
        max_tokens: 500,
        temperature: 0.3
      })
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error?.message || `API 请求失败 (${response.status})`);
    }

    const data = await response.json();
    return data.choices[0].message.content;
  },

  /**
   * 图片描述
   */
  async describeImage(base64Image) {
    const prompt = `你是一位温暖的AI助手，正在帮助一位视障人士"看见"世界。

请用简洁、温暖的语言描述这张图片，遵循以下规则：
1. 从整体到局部，先描述场景概览，再描述细节
2. 使用方位词（左边、右边、上方、下方）帮助定位
3. 如果有文字，请完整朗读文字内容
4. 如果有人的表情，请描述表情（微笑、严肃等）
5. 如果是商品，请描述品牌、名称、关键信息（如价格、保质期）
6. 语言要口语化、温暖，像是在和朋友聊天
7. 控制在 150 字以内

请直接输出描述内容，不要加任何前缀。`;

    return await this.callVisionAPI(base64Image, prompt);
  },

  /**
   * OCR 文字识别
   */
  async recognizeText(base64Image) {
    const prompt = `请识别图片中的所有文字内容。

规则：
1. 按从上到下、从左到右的顺序排列
2. 如果是菜单，请按分类整理，标注价格
3. 如果是文档/信件，请保持原文段落格式
4. 如果是标签/说明书，请分行列出关键信息
5. 只输出文字内容，不要添加任何解释或前缀
6. 如果图片中没有文字，请说"未检测到文字内容"`;

    return await this.callVisionAPI(base64Image, prompt);
  },

  /**
   * 颜色识别（AI 辅助）
   */
  async recognizeColor(base64Image) {
    const prompt = `请识别图片中主要物品的颜色。

规则：
1. 列出图片中 3-5 个主要颜色
2. 每个颜色用中文常见颜色名称描述（如"红色"、"天蓝色"、"墨绿色"）
3. 说明每种颜色对应的是什么物品
4. 用简洁的格式输出，例如：
   - 红色：衣服
   - 蓝色：天空
   - 绿色：树叶

请直接输出结果，不要加前缀。`;

    return await this.callVisionAPI(base64Image, prompt);
  },

  /**
   * 测试 API 连接
   */
  async testConnection() {
    const config = Settings.getApiConfig();
    if (!config.apiKey) {
      return { success: false, message: '请输入 API Key' };
    }

    try {
      const response = await fetch(`${config.baseUrl}/models`, {
        headers: {
          'Authorization': `Bearer ${config.apiKey}`
        }
      });

      if (response.ok) {
        return { success: true, message: '✅ 连接成功！API Key 有效' };
      } else if (response.status === 401) {
        return { success: false, message: '❌ API Key 无效，请检查' };
      } else if (response.status === 429) {
        return { success: true, message: '✅ 连接成功！但已达到速率限制' };
      } else {
        return { success: false, message: `❌ 连接失败 (${response.status})` };
      }
    } catch (err) {
      return { success: false, message: `❌ 连接失败：${err.message}` };
    }
  }
};

// ============================================
// 颜色识别模块（Canvas 像素分析）
// ============================================
const ColorDetector = {
  /**
   * 从图片中提取主要颜色
   */
  extractColors(imageElement, colorCount = 5) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');

    // 缩小图片以提高性能
    const size = 100;
    canvas.width = size;
    canvas.height = size;
    ctx.drawImage(imageElement, 0, 0, size, size);

    const imageData = ctx.getImageData(0, 0, size, size);
    const pixels = imageData.data;

    // 简单的颜色量化
    const colorMap = {};
    for (let i = 0; i < pixels.length; i += 4) {
      const r = Math.round(pixels[i] / 32) * 32;
      const g = Math.round(pixels[i + 1] / 32) * 32;
      const b = Math.round(pixels[i + 2] / 32) * 32;
      const key = `${r},${g},${b}`;
      colorMap[key] = (colorMap[key] || 0) + 1;
    }

    // 排序取前N个颜色
    const sorted = Object.entries(colorMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, colorCount);

    return sorted.map(([key, count]) => {
      const [r, g, b] = key.split(',').map(Number);
      return {
        rgb: { r, g, b },
        hex: `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`,
        name: this.rgbToChineseName(r, g, b),
        percentage: Math.round((count / (size * size)) * 100)
      };
    });
  },

  /**
   * RGB 转中文颜色名称
   */
  rgbToChineseName(r, g, b) {
    const hsl = this.rgbToHsl(r, g, b);
    const [h, s, l] = hsl;

    // 无彩色判断
    if (s < 10) {
      if (l < 20) return '黑色';
      if (l < 40) return '深灰色';
      if (l < 60) return '灰色';
      if (l < 80) return '浅灰色';
      return '白色';
    }

    // 有彩色判断
    let colorName = '';

    if (h < 15 || h >= 345) colorName = '红色';
    else if (h < 35) colorName = '橙色';
    else if (h < 55) colorName = '黄色';
    else if (h < 80) colorName = '黄绿色';
    else if (h < 160) colorName = '绿色';
    else if (h < 200) colorName = '青色';
    else if (h < 260) colorName = '蓝色';
    else if (h < 290) colorName = '紫色';
    else if (h < 345) colorName = '粉红色';

    // 明度修饰
    if (l < 25) colorName = '深' + colorName;
    else if (l < 40) colorName = '暗' + colorName;
    else if (l > 80) colorName = '浅' + colorName;
    else if (l > 65) colorName = '亮' + colorName;

    // 饱和度修饰
    if (s < 30) colorName = '灰' + colorName;

    return colorName;
  },

  /**
   * RGB 转 HSL
   */
  rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h, s, l = (max + min) / 2;

    if (max === min) {
      h = s = 0;
    } else {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      switch (max) {
        case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
        case g: h = ((b - r) / d + 2) / 6; break;
        case b: h = ((r - g) / d + 4) / 6; break;
      }
    }

    return [Math.round(h * 360), Math.round(s * 100), Math.round(l * 100)];
  }
};

// ============================================
// 光线检测模块
// ============================================
const LightDetector = {
  /**
   * 通过摄像头检测环境光线
   */
  async detect() {
    return new Promise((resolve, reject) => {
      navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' }
      }).then(stream => {
        const video = document.createElement('video');
        video.srcObject = stream;
        video.play();

        video.onloadedmetadata = () => {
          setTimeout(() => {
            const canvas = document.createElement('canvas');
            canvas.width = 64;
            canvas.height = 64;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(video, 0, 0, 64, 64);

            const imageData = ctx.getImageData(0, 0, 64, 64);
            const pixels = imageData.data;

            let totalBrightness = 0;
            const pixelCount = pixels.length / 4;

            for (let i = 0; i < pixels.length; i += 4) {
              // 使用感知亮度公式
              totalBrightness += (pixels[i] * 0.299 + pixels[i + 1] * 0.587 + pixels[i + 2] * 0.114);
            }

            const avgBrightness = totalBrightness / pixelCount;
            const percentage = Math.round((avgBrightness / 255) * 100);

            // 停止摄像头
            stream.getTracks().forEach(track => track.stop());
            video.srcObject = null;

            resolve(percentage);
          }, 500); // 等待摄像头稳定
        };
      }).catch(err => {
        reject(err);
      });
    });
  },

  /**
   * 根据亮度值返回描述
   */
  getBrightnessInfo(percentage) {
    if (percentage < 10) {
      return {
        level: '非常暗',
        icon: '🌑',
        description: '当前环境非常暗，请注意安全。建议开灯或使用手电筒。',
        color: '#1a1a2e',
        advice: '建议立即开灯'
      };
    } else if (percentage < 25) {
      return {
        level: '较暗',
        icon: '🌙',
        description: '当前环境较暗，阅读或操作手机可能有些困难。',
        color: '#2d3436',
        advice: '建议开灯'
      };
    } else if (percentage < 50) {
      return {
        level: '适中',
        icon: '⛅',
        description: '当前光线适中，适合日常活动。',
        color: '#636e72',
        advice: '光线舒适'
      };
    } else if (percentage < 75) {
      return {
        level: '明亮',
        icon: '☀️',
        description: '当前环境明亮，光线充足。',
        color: '#fdcb6e',
        advice: '光线充足'
      };
    } else {
      return {
        level: '非常亮',
        icon: '🔆',
        description: '当前环境非常亮，可能是在户外阳光下。注意防晒和保护眼睛。',
        color: '#f39c12',
        advice: '注意防晒'
      };
    }
  }
};

// ============================================
// 摄像头模块
// ============================================
const Camera = {
  stream: null,
  currentMode: 'describe', // describe | ocr | color

  /**
   * 打开摄像头
   */
  async open() {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'environment',
          width: { ideal: 1280 },
          height: { ideal: 960 }
        }
      });

      const video = document.getElementById('camera-preview');
      video.srcObject = this.stream;
      return true;
    } catch (err) {
      Utils.showToast('无法打开摄像头：' + err.message);
      return false;
    }
  },

  /**
   * 关闭摄像头
   */
  close() {
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
      this.stream = null;
    }
    const video = document.getElementById('camera-preview');
    video.srcObject = null;
  },

  /**
   * 拍照
   */
  takePhoto() {
    const video = document.getElementById('camera-preview');
    const canvas = document.getElementById('camera-canvas');

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0);

    Utils.vibrate(100);
    return canvas.toDataURL('image/jpeg', 0.9);
  },

  /**
   * 设置模式并打开相机页面
   */
  async openWithMode(mode) {
    this.currentMode = mode;

    const titles = {
      describe: '🖼️ 图片描述',
      ocr: '📝 文字识别',
      color: '🎨 颜色识别'
    };

    document.getElementById('camera-title').textContent = titles[mode] || '拍照识别';

    // 重置状态
    document.querySelector('.camera-preview-area').style.display = 'block';
    document.querySelector('.camera-actions').style.display = 'flex';
    document.getElementById('photo-preview-area').style.display = 'none';

    // 切换页面
    App.navigate('page-camera');

    // 打开摄像头
    const opened = await this.open();
    if (!opened) {
      App.navigate('page-home');
    }
  }
};

// ============================================
// 应用主逻辑
// ============================================
const App = {
  currentPhoto: null, // 当前拍摄的 base64 图片

  init() {
    Settings.init();
    Speech.init();
    this.bindEvents();
    this.initSettingsUI();

    // 欢迎语音
    setTimeout(() => {
      if (Settings.get('autoSpeak')) {
        Speech.speak('欢迎使用看见，AI视障生活助手。您可以拍照识别场景、读取文字、辨别颜色。');
      }
    }, 500);
  },

  /**
   * 页面导航
   */
  navigate(pageId) {
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    const target = document.getElementById(pageId);
    if (target) target.classList.add('active');

    // 页面切换时的触觉反馈
    Utils.vibrate(30);
  },

  /**
   * 绑定所有事件
   */
  bindEvents() {
    // ---- 首页功能按钮 ----
    document.getElementById('btn-describe').addEventListener('click', () => {
      Camera.openWithMode('describe');
    });

    document.getElementById('btn-ocr').addEventListener('click', () => {
      Camera.openWithMode('ocr');
    });

    document.getElementById('btn-color').addEventListener('click', () => {
      Camera.openWithMode('color');
    });

    document.getElementById('btn-light').addEventListener('click', () => {
      this.handleLightDetection();
    });

    // ---- 紧急求助 ----
    document.getElementById('btn-emergency').addEventListener('click', () => {
      this.handleEmergency();
    });

    // ---- 语音助手 ----
    const voiceBtn = document.getElementById('btn-voice-trigger');
    let isListening = false;

    voiceBtn.addEventListener('mousedown', async (e) => {
      e.preventDefault();
      if (!Speech.isRecognitionAvailable()) {
        Utils.showToast('您的浏览器不支持语音识别，请使用 Chrome');
        return;
      }
      isListening = true;
      voiceBtn.classList.add('listening');
      document.getElementById('voice-status').textContent = '正在聆听...';
      Utils.vibrate(50);

      try {
        const text = await Speech.startListening();
        document.getElementById('voice-status').textContent = `识别到："${text}"`;
        this.handleVoiceCommand(text);
      } catch (err) {
        document.getElementById('voice-status').textContent = '识别失败，请重试';
      } finally {
        isListening = false;
        voiceBtn.classList.remove('listening');
        setTimeout(() => {
          document.getElementById('voice-status').textContent = '试试说："帮我看看这是什么"';
        }, 2000);
      }
    });

    // 触摸支持
    voiceBtn.addEventListener('touchstart', (e) => {
      e.preventDefault();
      voiceBtn.dispatchEvent(new MouseEvent('mousedown'));
    });

    // ---- 拍照页按钮 ----
    document.getElementById('btn-camera-back').addEventListener('click', () => {
      Camera.close();
      App.navigate('page-home');
    });

    document.getElementById('btn-take-photo').addEventListener('click', () => {
      this.handleTakePhoto();
    });

    document.getElementById('file-upload').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;

      Utils.showLoading('正在处理图片...');
      try {
        const base64 = await Utils.fileToBase64(file);
        const compressed = await Utils.compressImage(base64);
        this.currentPhoto = compressed;
        this.showPhotoPreview(compressed);
        Camera.close();
      } catch (err) {
        Utils.showToast('图片处理失败');
      } finally {
        Utils.hideLoading();
      }
      // 重置 input
      e.target.value = '';
    });

    document.getElementById('btn-retake').addEventListener('click', () => {
      this.currentPhoto = null;
      document.querySelector('.camera-preview-area').style.display = 'block';
      document.querySelector('.camera-actions').style.display = 'flex';
      document.getElementById('photo-preview-area').style.display = 'none';
      Camera.open();
    });

    document.getElementById('btn-analyze').addEventListener('click', () => {
      this.handleAnalyze();
    });

    // ---- 结果页按钮 ----
    document.getElementById('btn-result-back').addEventListener('click', () => {
      this.currentPhoto = null;
      Speech.stopSpeaking();
      App.navigate('page-home');
    });

    document.getElementById('btn-speak-result').addEventListener('click', () => {
      const content = document.getElementById('result-content').innerText;
      Speech.speak(content);
    });

    document.getElementById('btn-copy-result').addEventListener('click', () => {
      const content = document.getElementById('result-content').innerText;
      Utils.copyToClipboard(content);
    });

    document.getElementById('btn-new-scan').addEventListener('click', () => {
      this.currentPhoto = null;
      Speech.stopSpeaking();
      Camera.openWithMode(Camera.currentMode);
    });

    // ---- 设置页 ----
    document.getElementById('btn-settings').addEventListener('click', () => {
      App.navigate('page-settings');
    });

    document.getElementById('btn-settings-back').addEventListener('click', () => {
      App.navigate('page-home');
    });

    // ---- 帮助页 ----
    document.getElementById('btn-help').addEventListener('click', () => {
      App.navigate('page-help');
    });

    document.getElementById('btn-help-back').addEventListener('click', () => {
      App.navigate('page-home');
    });

    // ---- 字体大小切换 ----
    document.getElementById('btn-font-size').addEventListener('click', () => {
      const sizes = ['small', 'medium', 'large', 'xlarge'];
      const current = Settings.get('fontSize');
      const nextIndex = (sizes.indexOf(current) + 1) % sizes.length;
      const next = sizes[nextIndex];

      document.body.classList.remove('font-small', 'font-medium', 'font-large', 'font-xlarge');
      document.body.classList.add(`font-${next}`);
      Settings.set('fontSize', next);

      const labels = { small: 'A', medium: 'A+', large: 'A++', xlarge: 'A+++' };
      document.getElementById('font-size-label').textContent = labels[next];
      Utils.showToast(`字体大小：${next}`);
    });

    // ---- 高对比度切换 ----
    document.getElementById('btn-contrast').addEventListener('click', () => {
      const isHigh = !Settings.get('highContrast');
      document.body.classList.toggle('high-contrast', isHigh);
      Settings.set('highContrast', isHigh);
      Utils.showToast(isHigh ? '高对比度模式已开启' : '高对比度模式已关闭');
    });
  },

  /**
   * 初始化设置页 UI
   */
  initSettingsUI() {
    // API 提供商
    const providerSelect = document.getElementById('api-provider');
    providerSelect.value = Settings.get('apiProvider');

    providerSelect.addEventListener('change', () => {
      const provider = providerSelect.value;
      const config = Settings.providerConfigs[provider];
      Settings.set('apiProvider', provider);
      Settings.set('apiBaseUrl', config.baseUrl);
      Settings.set('apiModel', config.model);

      document.getElementById('api-base-url').value = config.baseUrl;
      document.getElementById('api-model').value = config.model;
    });

    // API Key
    document.getElementById('api-key').value = Settings.get('apiKey');

    document.getElementById('btn-toggle-key').addEventListener('click', () => {
      const input = document.getElementById('api-key');
      input.type = input.type === 'password' ? 'text' : 'password';
    });

    document.getElementById('api-key').addEventListener('change', (e) => {
      Settings.set('apiKey', e.target.value.trim());
    });

    // API Base URL
    document.getElementById('api-base-url').value = Settings.get('apiBaseUrl');
    document.getElementById('api-base-url').addEventListener('change', (e) => {
      Settings.set('apiBaseUrl', e.target.value.trim());
    });

    // API Model
    document.getElementById('api-model').value = Settings.get('apiModel');
    document.getElementById('api-model').addEventListener('change', (e) => {
      Settings.set('apiModel', e.target.value.trim());
    });

    // 测试连接
    document.getElementById('btn-test-api').addEventListener('click', async () => {
      const resultEl = document.getElementById('api-test-result');
      resultEl.textContent = '正在测试连接...';
      const result = await Vision.testConnection();
      resultEl.textContent = result.message;
    });

    // 语音设置
    const rateSlider = document.getElementById('speech-rate');
    rateSlider.value = Settings.get('speechRate');
    document.getElementById('speech-rate-value').textContent = Settings.get('speechRate').toFixed(1) + 'x';
    rateSlider.addEventListener('input', () => {
      const val = parseFloat(rateSlider.value);
      Settings.set('speechRate', val);
      document.getElementById('speech-rate-value').textContent = val.toFixed(1) + 'x';
    });

    // 自动朗读
    document.getElementById('auto-speak').checked = Settings.get('autoSpeak');
    document.getElementById('auto-speak').addEventListener('change', (e) => {
      Settings.set('autoSpeak', e.target.checked);
    });

    // 语音选择
    document.getElementById('voice-select').addEventListener('change', (e) => {
      Settings.set('voiceName', e.target.value);
    });

    // 紧急联系人
    document.getElementById('emergency-name').value = Settings.get('emergencyName');
    document.getElementById('emergency-phone').value = Settings.get('emergencyPhone');

    document.getElementById('btn-save-emergency').addEventListener('click', () => {
      Settings.set('emergencyName', document.getElementById('emergency-name').value.trim());
      Settings.set('emergencyPhone', document.getElementById('emergency-phone').value.trim());
      Utils.showToast('紧急联系人已保存');
    });
  },

  /**
   * 处理拍照
   */
  handleTakePhoto() {
    const photo = Camera.takePhoto();
    this.currentPhoto = photo;
    this.showPhotoPreview(photo);
    Camera.close();
  },

  /**
   * 显示照片预览
   */
  showPhotoPreview(base64) {
    document.querySelector('.camera-preview-area').style.display = 'none';
    document.querySelector('.camera-actions').style.display = 'none';
    document.getElementById('photo-preview-area').style.display = 'block';
    document.getElementById('photo-preview').src = base64;
  },

  /**
   * 处理分析
   */
  async handleAnalyze() {
    if (!this.currentPhoto) {
      Utils.showToast('请先拍照或上传图片');
      return;
    }

    const mode = Camera.currentMode;
    const loadingTexts = {
      describe: '正在分析图片内容...',
      ocr: '正在识别文字...',
      color: '正在识别颜色...'
    };

    Utils.showLoading(loadingTexts[mode] || '正在识别中...');

    try {
      let result;

      switch (mode) {
        case 'describe':
          result = await Vision.describeImage(this.currentPhoto);
          this.showDescribeResult(result);
          break;
        case 'ocr':
          result = await Vision.recognizeText(this.currentPhoto);
          this.showOCRResult(result);
          break;
        case 'color':
          result = await Vision.recognizeColor(this.currentPhoto);
          this.showColorResult(result);
          break;
      }

      App.navigate('page-result');

      // 自动朗读
      if (Settings.get('autoSpeak')) {
        Speech.speak(result);
      }
    } catch (err) {
      Utils.showToast(err.message);
    } finally {
      Utils.hideLoading();
    }
  },

  /**
   * 显示图片描述结果
   */
  showDescribeResult(text) {
    document.getElementById('result-title').textContent = '🖼️ 图片描述';
    document.getElementById('result-content').innerHTML = `
      <div class="result-image-preview">
        <img src="${this.currentPhoto}" alt="识别的图片">
      </div>
      <div class="result-card">
        <h3>👁️ AI 描述</h3>
        <p>${this.escapeHtml(text)}</p>
      </div>
    `;
  },

  /**
   * 显示 OCR 结果
   */
  showOCRResult(text) {
    document.getElementById('result-title').textContent = '📝 文字识别';
    document.getElementById('result-content').innerHTML = `
      <div class="result-image-preview">
        <img src="${this.currentPhoto}" alt="识别的图片">
      </div>
      <div class="result-card">
        <h3>📄 识别到的文字</h3>
        <p style="white-space:pre-wrap; line-height:2;">${this.escapeHtml(text)}</p>
      </div>
    `;
  },

  /**
   * 显示颜色识别结果
   */
  showColorResult(text) {
    document.getElementById('result-title').textContent = '🎨 颜色识别';

    // 同时用 Canvas 做本地颜色分析
    const img = new Image();
    img.onload = () => {
      const colors = ColorDetector.extractColors(img, 5);
      let colorHtml = colors.map(c => `
        <div class="color-result">
          <div class="color-swatch" style="background-color:${c.hex}"></div>
          <div class="color-info">
            <div class="color-name">${c.name}</div>
            <div class="color-hex">${c.hex} · 占比 ${c.percentage}%</div>
          </div>
        </div>
      `).join('');

      document.getElementById('result-content').innerHTML = `
        <div class="result-image-preview">
          <img src="${this.currentPhoto}" alt="识别的图片">
        </div>
        <div class="result-card">
          <h3>🎨 颜色分析</h3>
          ${colorHtml}
        </div>
        <div class="result-card">
          <h3>🤖 AI 描述</h3>
          <p>${this.escapeHtml(text)}</p>
        </div>
      `;
    };
    img.src = this.currentPhoto;
  },

  /**
   * 处理光线检测
   */
  async handleLightDetection() {
    Utils.showLoading('正在检测环境光线...');

    try {
      const percentage = await LightDetector.detect();
      const info = LightDetector.getBrightnessInfo(percentage);

      document.getElementById('result-title').textContent = '☀️ 光线检测';
      document.getElementById('result-content').innerHTML = `
        <div class="result-card">
          <div class="light-result">
            <div class="light-icon">${info.icon}</div>
            <div class="light-level">${info.level} (${percentage}%)</div>
            <div class="light-desc">${info.description}</div>
            <div class="light-bar">
              <div class="light-bar-fill" style="width:${percentage}%; background:${info.color}"></div>
            </div>
          </div>
        </div>
      `;

      App.navigate('page-result');

      if (Settings.get('autoSpeak')) {
        Speech.speak(`当前环境光线${info.level}，亮度${percentage}%。${info.description}`);
      }
    } catch (err) {
      Utils.showToast('光线检测失败：' + err.message);
    } finally {
      Utils.hideLoading();
    }
  },

  /**
   * 处理紧急求助
   */
  handleEmergency() {
    const phone = Settings.get('emergencyPhone');
    if (!phone) {
      Utils.showToast('请先在设置中配置紧急联系人');
      App.navigate('page-settings');
      return;
    }

    const name = Settings.get('emergencyName') || '紧急联系人';
    if (confirm(`确定要拨打 ${name}（${phone}）的电话吗？`)) {
      window.location.href = `tel:${phone}`;
    }
  },

  /**
   * 处理语音指令
   */
  handleVoiceCommand(text) {
    const lower = text.toLowerCase();

    if (lower.includes('看看') || lower.includes('什么') || lower.includes('描述') || lower.includes('识别')) {
      if (lower.includes('文字') || lower.includes('读') || lower.includes('字')) {
        Camera.openWithMode('ocr');
        Speech.speak('好的，请对准要识别的文字拍照');
      } else if (lower.includes('颜色') || lower.includes('色')) {
        Camera.openWithMode('color');
        Speech.speak('好的，请对准要识别颜色的物品拍照');
      } else {
        Camera.openWithMode('describe');
        Speech.speak('好的，请对准要识别的场景拍照');
      }
    } else if (lower.includes('光线') || lower.includes('亮') || lower.includes('暗')) {
      this.handleLightDetection();
    } else if (lower.includes('设置')) {
      App.navigate('page-settings');
      Speech.speak('已打开设置');
    } else if (lower.includes('帮助') || lower.includes('怎么用')) {
      App.navigate('page-help');
      Speech.speak('已打开帮助页面');
    } else if (lower.includes('返回') || lower.includes('回家') || lower.includes('首页')) {
      Speech.stopSpeaking();
      Camera.close();
      App.navigate('page-home');
      Speech.speak('已返回首页');
    } else if (lower.includes('打电话') || lower.includes('求助') || lower.includes('紧急')) {
      this.handleEmergency();
    } else {
      // 默认当作图片描述
      Camera.openWithMode('describe');
      Speech.speak('好的，请对准要识别的场景拍照');
    }
  },

  /**
   * HTML 转义
   */
  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
};

// ============================================
// 启动应用
// ============================================
document.addEventListener('DOMContentLoaded', () => {
  App.init();
});
