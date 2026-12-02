import {jsx as _jsx} from "react/jsx-runtime";export default function MicButton({ active, onClick, text, style }) {
  return (
    _jsx('button', { className: 'btn sm ' + (active ? 'primary mic-on' : 'ghost'), onClick: onClick, style: style, children: 
      active ? '■ 停止' : '🎤 ' + (text || '语音')
    })
  );
}
