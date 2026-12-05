import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider, useTheme, THEME_KEY } from "../context/ThemeContext";
import { mockMatchMedia } from "./setup";

function Probe() {
  const { mode, resolved, setMode } = useTheme();
  return (
    <div>
      <span data-testid="state">{mode}/{resolved}</span>
      <button onClick={() => setMode("dark")}>escuro</button>
      <button onClick={() => setMode("light")}>claro</button>
      <button onClick={() => setMode("auto")}>auto</button>
    </div>
  );
}
const root = () => document.documentElement.getAttribute("data-theme");

describe("tema", () => {
  it("sem escolha prévia segue o sistema operacional (claro)", () => {
    mockMatchMedia(false);
    render(<ThemeProvider><Probe /></ThemeProvider>);
    expect(screen.getByTestId("state")).toHaveTextContent("auto/light");
    expect(root()).toBe("light");
  });

  it("sem escolha prévia segue o sistema operacional (escuro)", () => {
    mockMatchMedia(true);
    render(<ThemeProvider><Probe /></ThemeProvider>);
    expect(screen.getByTestId("state")).toHaveTextContent("auto/dark");
    expect(root()).toBe("dark");
  });

  it("troca imediatamente e persiste a escolha", async () => {
    render(<ThemeProvider><Probe /></ThemeProvider>);
    await userEvent.click(screen.getByText("escuro"));
    expect(root()).toBe("dark");
    expect(localStorage.getItem(THEME_KEY)).toBe("dark");
    await userEvent.click(screen.getByText("claro"));
    expect(root()).toBe("light");
    expect(localStorage.getItem(THEME_KEY)).toBe("light");
  });

  it("restaura a escolha salva ao reabrir", () => {
    localStorage.setItem(THEME_KEY, "dark");
    mockMatchMedia(false); // sistema claro, mas a escolha explícita vence
    render(<ThemeProvider><Probe /></ThemeProvider>);
    expect(screen.getByTestId("state")).toHaveTextContent("dark/dark");
    expect(root()).toBe("dark");
  });

  it("no modo automático acompanha mudanças do sistema em tempo real", () => {
    const mm = mockMatchMedia(false);
    render(<ThemeProvider><Probe /></ThemeProvider>);
    expect(root()).toBe("light");
    act(() => mm.setDark(true));
    expect(root()).toBe("dark");
  });

  it("ignora valor inválido salvo e volta ao automático", () => {
    localStorage.setItem(THEME_KEY, "roxo");
    render(<ThemeProvider><Probe /></ThemeProvider>);
    expect(screen.getByTestId("state")).toHaveTextContent("auto/");
  });

  it("não quebra quando o localStorage lança erro", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("cheio"); });
    render(<ThemeProvider><Probe /></ThemeProvider>);
    await userEvent.click(screen.getByText("escuro"));
    expect(root()).toBe("dark");
  });
});
