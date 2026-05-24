document.addEventListener('DOMContentLoaded', async () => {
  const urlInput = document.getElementById('urlInput');
  const submitBtn = document.getElementById('submitBtn');
  const resultContainer = document.getElementById('resultContainer');
  const resultContent = document.getElementById('resultContent');

  let currentMediaData = null; 
  let currentPlatform = "youtube"; // Lưu trữ tên nền tảng (tiktok, facebook...)

  // ==========================================
  // 1. KIỂM TRA ĐƯỜNG DẪN & AUTO LOAD
  // ==========================================
  function isAutoLoadUrl(url) {
    const popularDomains = [
      'youtube.com/watch', 'youtu.be/', 'zingmp3.vn', 'tiktok.com', 
      'facebook.com', 'instagram.com', 'twitter.com', 'x.com', 
      'soundcloud.com', 'reddit.com', 'bilibili.com', 'vimeo.com', 'twitch.tv'
    ];
    return popularDomains.some(domain => url.includes(domain));
  }

  function isValidUrl(url) {
    return url.startsWith('http://') || url.startsWith('https://');
  }

  // Tự động bắt link khi mở Extension
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab && tab.url && isAutoLoadUrl(tab.url)) {
    urlInput.value = tab.url;
    processDownload(tab.url);
  } else {
    urlInput.placeholder = "Dán link YT, TikTok, FB, IG, SoundCloud...";
  }

  // Lắng nghe sự kiện dán link thủ công
  document.getElementById('downloadForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const url = urlInput.value.trim();
    if (isValidUrl(url)) {
      processDownload(url);
    } else {
      alert("Vui lòng nhập đường link hợp lệ (bắt đầu bằng http:// hoặc https://)");
    }
  });

  // ==========================================
  // HÀM TIỆN ÍCH
  // ==========================================
  function getSafeFilename(name) {
    if (!name) return 'OmniDown_Media';
    return name
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/[<>:"\/\\|?*\x00-\x1F]/g, '_')
      .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '')
      .replace(/\s+/g, ' ')
      .replace(/^\.+|\.+$/g, '')
      .trim() || 'OmniDown_Media';
  }

  function getPlatformNameFallback(link) {
    try {
      return new URL(link).hostname.replace('www.', '').split('.')[0];
    } catch {
      return "youtube"; 
    }
  }

  // Xóa sạch Cookie để vượt giới hạn Quota của máy chủ Snapvie
  function clearSnapvieCookies() {
    return new Promise((resolve) => {
      if (!chrome.cookies) return resolve();
      chrome.cookies.getAll({ domain: "snapvie.com" }, (cookies) => {
        if (!cookies || cookies.length === 0) return resolve();
        
        let pending = cookies.length;
        cookies.forEach(cookie => {
          const domain = cookie.domain.startsWith('.') ? cookie.domain.substring(1) : cookie.domain;
          const url = "http" + (cookie.secure ? "s" : "") + "://" + domain + cookie.path;
          chrome.cookies.remove({ url: url, name: cookie.name }, () => {
            pending--;
            if (pending === 0) resolve();
          });
        });
      });
    });
  }

  // ==========================================
  // 2. PHÂN LOẠI & TRÍCH XUẤT DỮ LIỆU TỪ MÁY CHỦ
  // ==========================================
  async function processDownload(url) {
    submitBtn.textContent = 'ĐANG XỬ LÝ...';
    submitBtn.disabled = true;
    resultContainer.style.display = 'none';

    await clearSnapvieCookies();

    try {
      // Nhánh 1: ZingMP3 (Sử dụng API Vuiz)
      if (url.includes('zingmp3.vn')) {
        const payload = new URLSearchParams();
        payload.append("link", url);
        
        const res = await fetch("https://m.vuiz.net/getlink/mp3zing/api.php", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: payload
        });
        
        const textResponse = await res.text();
        let htmlContent = "";
        try {
          const json = JSON.parse(textResponse);
          htmlContent = json.success || textResponse;
        } catch (err) {
          htmlContent = textResponse;
        }
        
        const parser = new DOMParser();
        const doc = parser.parseFromString(htmlContent, 'text/html');
        const a = doc.querySelector('a[href*="filename="]');
        
        if (a) {
          const link = a.getAttribute('href');
          const qualityMatch = (a.innerText || a.textContent || "").match(/([0-9]+Kbps)/i);
          renderZing(link, qualityMatch ? qualityMatch[1] : "Audio");
        } else {
          showError('Không tìm thấy link MP3. Có thể bài hát bị đánh bản quyền.');
        }
      } 
      // Nhánh 2: MỌI NỀN TẢNG KHÁC (TikTok, FB, YT...)
      else {
        const res = await fetch("https://snapvie.com/api/proxy/extract", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: url, bypass_cache: false })
        });
        const data = await res.json();
        
        if (data.status === 'success') {
          currentMediaData = data.metadata;
          // Lưu lại chính xác nền tảng do máy chủ định dạng
          currentPlatform = data.platform || getPlatformNameFallback(url);
          renderMedia('video'); 
        } else {
          showError('Không thể trích xuất media từ đường link này.');
        }
      }
    } catch (err) {
      showError('Lỗi kết nối máy chủ!');
    } finally {
      submitBtn.textContent = 'TẢI XUỐNG';
      submitBtn.disabled = false;
    }
  }

  function showError(msg) {
    resultContent.innerHTML = `<p style="color: #ef4444; font-size: 13px; text-align: center;">${msg}</p>`;
    resultContainer.style.display = 'block';
  }

  // ==========================================
  // 3. HIỂN THỊ GIAO DIỆN NÚT TẢI
  // ==========================================
  function renderZing(link, quality) {
    resultContent.innerHTML = `
      <div class="item-card">
        <div class="item-info">
          <p class="quality">Âm thanh (ZingMP3)</p>
          <p class="desc">Chất lượng: ${quality}</p>
        </div>
        <button class="btn-download trigger-download" data-url="${link}" data-filename="ZingMP3_Audio.mp3" style="background: var(--accent); color: var(--bg-main);">Tải về</button>
      </div>
    `;
    resultContainer.style.display = 'block';
    attachDownloadEvents();
  }

  function sortByQuality(formats) {
    return formats.sort((a, b) => {
      const getNum = (q) => {
        const match = (q || '').match(/\d+/);
        return match ? parseInt(match[0], 10) : 0;
      };
      const numA = getNum(a.quality);
      const numB = getNum(b.quality);
      
      // Nếu cùng chất lượng, so sánh filesize (xử lý an toàn nếu filesize bị undefined)
      if (numA === numB) return (b.filesize || 0) - (a.filesize || 0);
      return numB - numA;
    });
  }

  window.renderMedia = function(activeTabId) {
    const formats = currentMediaData.formats || [];
    
    const audio = sortByQuality(formats.filter(f => f.is_audio_only));
    const video = sortByQuality(formats.filter(f => f.has_audio && !f.is_audio_only));
    const videoNoAudio = sortByQuality(formats.filter(f => !f.has_audio && !f.is_audio_only));

    const tabs = [
      { id: 'video', label: 'Video', count: video.length, data: video },
      { id: 'audio', label: 'Âm thanh', count: audio.length, data: audio },
      { id: 'video_no_audio', label: 'Chỉ hình', count: videoNoAudio.length, data: videoNoAudio }
    ];

    let safeActiveTabId = activeTabId;
    const currentTabObj = tabs.find(t => t.id === safeActiveTabId);
    if (!currentTabObj || currentTabObj.count === 0) {
      const fallbackTab = tabs.find(t => t.count > 0);
      safeActiveTabId = fallbackTab ? fallbackTab.id : 'video';
    }

    const displayData = tabs.find(t => t.id === safeActiveTabId)?.data || [];

    let html = `
      <div class="yt-meta">
        <img src="${currentMediaData.thumbnail || ''}" class="yt-thumb" onerror="this.style.display='none'">
        <p class="yt-title">${currentMediaData.title || 'Media File'}</p>
      </div>
      <div class="tabs">
    `;

    tabs.forEach(t => {
      const isDisabled = t.count === 0;
      const isActive = safeActiveTabId === t.id;
      html += `<button data-tab="${t.id}" class="tab-btn ${isActive ? 'active' : ''}" ${isDisabled ? 'disabled' : ''}>${t.label} (${t.count})</button>`;
    });

    html += `</div><div class="format-list">`;

    let safeTitle = getSafeFilename(currentMediaData.title);

    displayData.forEach(fmt => {
      const typeText = fmt.is_audio_only ? 'Âm thanh' : (fmt.has_audio ? 'Video' : 'Video không tiếng');
      // Xử lý an toàn nếu filesize không tồn tại (như định dạng watermark của TikTok)
      const mbSize = fmt.filesize ? Math.round(fmt.filesize / 1024 / 1024 * 10) / 10 + ' MB' : 'Không rõ';
      const safeQuality = getSafeFilename(fmt.quality || 'Media');
      const ext = fmt.ext || 'mp4';
      const finalFileName = `${safeTitle} - ${safeQuality}.${ext}`;

      // Gắn chặt format_id và stream_context_id vào nút bấm
      const formatId = fmt.format_id || '';
      const contextId = fmt.stream_context_id || '';

      html += `
        <div class="item-card">
          <div class="item-info">
            <p class="quality">${fmt.quality || typeText} <span class="badge">${ext}</span></p>
            <p class="desc">${typeText} • ${mbSize}</p>
          </div>
          <button class="btn-download trigger-download" 
            data-url="${fmt.url}" 
            data-filename="${finalFileName}"
            data-format-id="${formatId}"
            data-context-id="${contextId}">
            Tải
          </button>
        </div>
      `;
    });

    html += `</div>`;
    resultContent.innerHTML = html;
    resultContainer.style.display = 'block';

    document.querySelectorAll('.tab-btn').forEach(btn => {
      if (!btn.disabled) {
        btn.addEventListener('click', (e) => {
          renderMedia(e.target.getAttribute('data-tab'));
        });
      }
    });

    attachDownloadEvents();
  }

  // ==========================================
  // 4. KIỂM SOÁT LUỒNG TẢI & GỌI PROXY
  // ==========================================
  function attachDownloadEvents() {
    document.querySelectorAll('.trigger-download').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const rawVideoUrl = e.target.getAttribute('data-url');
        const fileName = e.target.getAttribute('data-filename');
        const formatId = e.target.getAttribute('data-format-id');
        const contextId = e.target.getAttribute('data-context-id');
        
        const originalText = e.target.textContent;
        e.target.textContent = 'Đang tạo luồng...';
        e.target.disabled = true;

        try {
          // Bỏ qua Proxy nếu là ZingMP3
          if (rawVideoUrl.includes('vuiz.net') || fileName.includes('ZingMP3')) {
            chrome.downloads.download({ url: rawVideoUrl, filename: fileName, saveAs: false });
            return;
          }

          const formatExt = fileName.split('.').pop();
          const isAudioOnly = formatExt === 'm4a' || formatExt === 'mp3' || fileName.includes('Âm thanh');

          // Gọi API Prepare với Payload siêu chuẩn xác
          const prepareRes = await fetch("https://snapvie.com/api/proxy/downloads/prepare", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              "request_id": crypto.randomUUID(), 
              "title": currentMediaData ? currentMediaData.title : "OmniDown_Media",
              "platform": currentPlatform, 
              "source_url": document.getElementById('urlInput').value.trim(),
              "extract_audio": false,
              "extract_video": false,
              "requested_output_ext": null,
              "video_url": rawVideoUrl,
              "video_ext": formatExt,
              
              "video_format_id": formatId || null, 
              "video_has_audio": true, 
              "video_is_audio_only": isAudioOnly,
              "video_stream_context_id": contextId || null,
              "video_alternate_format_ids": [],
              
              "audio_url": null,
              "audio_ext": null,
              "audio_format_id": null,
              "audio_has_audio": null,
              "audio_is_audio_only": null,
              "audio_stream_context_id": null,
              "audio_alternate_format_ids": []
            })
          });

          const prepareData = await prepareRes.json();

          if (prepareData.download_url) {
            let proxyPath = prepareData.download_url;
            if (proxyPath.startsWith('/api/stream')) {
              proxyPath = proxyPath.replace('/api/stream', '/api/proxy/stream');
            }
            const proxyUrl = "https://snapvie.com" + proxyPath;

            chrome.downloads.download({
              url: proxyUrl,
              filename: fileName,
              saveAs: false
            }, (downloadId) => {
              if (chrome.runtime.lastError) fallbackDownload(rawVideoUrl, fileName);
            });

          } else {
            fallbackDownload(rawVideoUrl, fileName);
          }

        } catch (error) {
          fallbackDownload(rawVideoUrl, fileName); 
        } finally {
          e.target.textContent = originalText;
          e.target.disabled = false;
          // Luôn dọn dẹp hiện trường (xóa cookie) sau khi lệnh tải đã kích hoạt
          await clearSnapvieCookies();
        }
      });
    });
  }

  function fallbackDownload(url, filename) {
    chrome.downloads.download({ url: url, filename: filename }, () => {
      // Nếu Chrome vẫn từ chối cái tên, ta tải file gốc bằng URL thô
      if (chrome.runtime.lastError) {
        chrome.downloads.download({ url: url }); 
      }
    });
  }
});