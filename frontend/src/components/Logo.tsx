import { useState } from "react";

interface Props {
  size?: number;
  className?: string;
}

/**
 * Logo oficial do Anhangá, exibida sem alterações sobre um selo claro
 * (o traço é preto, então precisa de fundo claro também no tema escuro).
 *
 * Usa /images/anhanga-logo.svg. Enquanto o arquivo SVG oficial não for colocado em
 * frontend/public/images/, cai automaticamente para a versão PNG fornecida.
 */
export function Logo({ size = 40, className = "" }: Props) {
  const [src, setSrc] = useState("/images/anhanga-logo.svg");
  return (
    <span className={`logo-badge ${className}`} style={{ width: size + 12, height: size + 12 }}>
      <img
        src={src}
        alt="Logo do Anhangá"
        width={size}
        height={size}
        style={{ objectFit: "contain" }}
        onError={() => setSrc((s) => (s.endsWith(".png") ? s : "/images/anhanga-logo.png"))}
      />
    </span>
  );
}
