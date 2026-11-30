import React, { useState } from 'react';
import { 
  X, 
  Download, 
  Copy, 
  Check, 
  FileText, 
  FileCode, 
  FolderOpen, 
  CheckCircle2,
  AlertCircle
} from 'lucide-react';

export default function ExportOrderModal({
  isOpen,
  onClose,
  packs,
  currentFolder,
  onOpenFolder
}) {
  const [activeTab, setActiveTab] = useState('text'); // 'text' | 'json'
  const [copied, setCopied] = useState(false);
  const [saveStatus, setSaveStatus] = useState(null);

  if (!isOpen) return null;

  const enabledCount = packs.filter(p => p.enabled).length;
  const disabledCount = packs.length - enabledCount;

  // Generate plain text report
  const generateTextReport = () => {
    const lines = [
      '========================================================================',
      "Danh sách thứ tự resource pack - Sor3n's Pack",
      `Thời gian xuất: ${new Date().toLocaleString('vi-VN')}`,
      `Thư mục nguồn: ${currentFolder || 'Không xác định'}`,
      `Tổng số pack: ${packs.length} (${enabledCount} đang bật, ${disabledCount} đã tắt)`,
      '========================================================================\n',
      '[Thứ tự từ trên xuống dưới - trên cùng là ưu tiên cao nhất]\n'
    ];

    packs.forEach((p, idx) => {
      const rank = String(idx + 1).padStart(2, '0');
      const status = p.enabled ? '[✓ BẬT]' : '[✗ TẮT]';
      const sizeMb = (p.size / (1024 * 1024)).toFixed(1);
      lines.push(`#${rank}. ${status.padEnd(8, ' ')} ${p.fileName} (${sizeMb} MB)`);
    });

    lines.push('\n========================================================================');
    lines.push('Ghi chú hệ thống:');
    lines.push('- Pack ở vị trí #01 có độ ưu tiên cao nhất, đè lên các pack phía dưới.');
    lines.push('- Fresh Animations: Các bản FA+ cần nằm trên FreshAnimations gốc để hoạt động.');
    lines.push('========================================================================');

    return lines.join('\n');
  };

  // Generate JSON format
  const generateJsonReport = () => {
    const data = {
      project: "Sor3n's Pack",
      exportedAt: new Date().toISOString(),
      folder: currentFolder,
      totalPacks: packs.length,
      order: packs.map((p, idx) => ({
        rank: idx + 1,
        fileName: p.fileName,
        name: p.name,
        enabled: p.enabled,
        sizeBytes: p.size
      }))
    };
    return JSON.stringify(data, null, 2);
  };

  const textContent = generateTextReport();
  const jsonContent = generateJsonReport();
  const currentContent = activeTab === 'text' ? textContent : jsonContent;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(currentContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  };

  const handleSaveFile = async () => {
    setSaveStatus(null);
    if (window.electronAPI && window.electronAPI.exportOrderFile) {
      const defaultName = activeTab === 'text' ? 'Sor3nPack_ThuTu.txt' : 'Sor3nPack_ThuTu.json';
      const format = activeTab === 'text' ? 'txt' : 'json';
      const res = await window.electronAPI.exportOrderFile({
        content: currentContent,
        defaultName,
        format
      });

      if (res && res.success) {
        setSaveStatus({ success: true, path: res.filePath });
      } else if (res && !res.canceled) {
        setSaveStatus({ success: false, error: res.error || 'Không thể lưu file' });
      }
    } else {
      // Fallback download in web browser
      const blob = new Blob([currentContent], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = activeTab === 'text' ? 'Sor3nPack_ThuTu.txt' : 'Sor3nPack_ThuTu.json';
      a.click();
      URL.revokeObjectURL(url);
      setSaveStatus({ success: true, path: a.download });
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-[#1a1c23] border border-[#2e323e] rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-4 border-b border-[#2a2d36] flex items-center justify-between bg-[#15171c]">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400">
              <Download className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-gray-100">Xuất danh sách thứ tự resource pack</h2>
              <p className="text-[11px] text-gray-400">
                Lưu trữ và đối chiếu danh sách {packs.length} pack để sử dụng lâu dài
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1 rounded-lg text-gray-400 hover:text-white hover:bg-[#252832] transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 space-y-3.5 overflow-hidden flex-1 flex flex-col">
          {/* Format selection tabs */}
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-1.5 bg-[#14161b] p-1 rounded-lg border border-[#2a2d36]">
              <button
                onClick={() => setActiveTab('text')}
                className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition ${
                  activeTab === 'text'
                    ? 'bg-[#252934] text-emerald-400 border border-[#3b4152]'
                    : 'text-gray-400 hover:text-gray-200'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Văn bản (.txt)</span>
              </button>
              <button
                onClick={() => setActiveTab('json')}
                className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition ${
                  activeTab === 'json'
                    ? 'bg-[#252934] text-emerald-400 border border-[#3b4152]'
                    : 'text-gray-400 hover:text-gray-200'
                }`}
              >
                <FileCode className="w-3.5 h-3.5" />
                <span>Cấu hình JSON (.json)</span>
              </button>
            </div>

            <div className="text-[11px] text-gray-400 flex items-center space-x-2">
              <span className="text-emerald-400 font-semibold">{enabledCount} Bật</span>
              <span>•</span>
              <span className="text-gray-400">{disabledCount} Tắt</span>
            </div>
          </div>

          {/* Preview Textbox */}
          <div className="flex-1 min-h-[260px] bg-[#121317] border border-[#262933] rounded-lg p-3 font-mono text-xs text-gray-300 overflow-y-auto whitespace-pre select-text">
            {currentContent}
          </div>

          {saveStatus && (
            <div className={`p-2.5 rounded-lg flex items-center justify-between text-xs ${
              saveStatus.success 
                ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300' 
                : 'bg-red-500/10 border border-red-500/30 text-red-300'
            }`}>
              <div className="flex items-center space-x-2 truncate">
                {saveStatus.success ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                )}
                <span className="truncate">
                  {saveStatus.success ? `Đã lưu file: ${saveStatus.path}` : saveStatus.error}
                </span>
              </div>
              {saveStatus.success && onOpenFolder && (
                <button
                  onClick={() => onOpenFolder(saveStatus.path)}
                  className="flex items-center space-x-1 text-emerald-400 hover:underline shrink-0 ml-2 font-medium"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>Mở file</span>
                </button>
              )}
            </div>
          )}

          <div className="text-[11px] text-gray-400 bg-[#16181e] p-2.5 rounded-lg border border-[#252833] flex items-center justify-between">
            <span>💡 Hệ thống đã tự động lưu file <code className="text-emerald-400 font-mono">pack-order.txt</code> và <code className="text-blue-400 font-mono">pack-order.json</code> trong thư mục dự án.</span>
          </div>
        </div>

        {/* Footer actions */}
        <div className="p-4 border-t border-[#2a2d36] bg-[#15171c] flex items-center justify-between">
          <button
            onClick={handleCopy}
            className="flex items-center space-x-1.5 px-3 py-2 rounded-lg bg-[#22252e] hover:bg-[#2b2f3a] border border-[#333744] text-gray-300 hover:text-white text-xs font-medium transition"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-400">Đã sao chép!</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Sao chép vào clipboard</span>
              </>
            )}
          </button>

          <div className="flex items-center space-x-2.5">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-gray-400 hover:text-white text-xs font-medium transition"
            >
              Đóng
            </button>
            <button
              onClick={handleSaveFile}
              className="flex items-center space-x-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-lg shadow-emerald-950/40 transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Lưu thành file</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
