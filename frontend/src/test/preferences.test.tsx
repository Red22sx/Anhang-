import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PREFS_KEY, PreferencesProvider, usePreferences } from "../context/PreferencesContext";

function Probe() {
  const { prefs, update, reset } = usePreferences();
  return (
    <div>
      <span data-testid="p">{prefs.defaultPeriodDays}|{prefs.map.cluster ? "c" : "n"}|{prefs.general.timezone}</span>
      <button onClick={() => update({ defaultPeriodDays: 30, map: { cluster: false } })}>mudar</button>
      <button onClick={() => update({ general: { reduceMotion: true, largeText: true } })}>acess</button>
      <button onClick={reset}>reset</button>
    </div>
  );
}

describe("preferências", () => {
  it("persistem e são restauradas", async () => {
    const { unmount } = render(<PreferencesProvider><Probe /></PreferencesProvider>);
    expect(screen.getByTestId("p")).toHaveTextContent("7|c|America/Manaus");
    await userEvent.click(screen.getByText("mudar"));
    expect(JSON.parse(localStorage.getItem(PREFS_KEY)!).defaultPeriodDays).toBe(30);
    unmount();
    render(<PreferencesProvider><Probe /></PreferencesProvider>);
    expect(screen.getByTestId("p")).toHaveTextContent("30|n|");
  });

  it("acessibilidade altera atributos do documento e reset restaura o padrão", async () => {
    render(<PreferencesProvider><Probe /></PreferencesProvider>);
    await userEvent.click(screen.getByText("acess"));
    expect(document.documentElement.getAttribute("data-motion")).toBe("reduce");
    expect(document.documentElement.getAttribute("data-text")).toBe("large");
    await userEvent.click(screen.getByText("reset"));
    expect(document.documentElement.hasAttribute("data-motion")).toBe(false);
    expect(screen.getByTestId("p")).toHaveTextContent("7|c|");
  });

  it("JSON corrompido não derruba a aplicação", () => {
    localStorage.setItem(PREFS_KEY, "{lixo");
    render(<PreferencesProvider><Probe /></PreferencesProvider>);
    expect(screen.getByTestId("p")).toHaveTextContent("7|c|");
  });

  it("preferências parciais antigas são completadas com o padrão", () => {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ defaultPeriodDays: 3 }));
    render(<PreferencesProvider><Probe /></PreferencesProvider>);
    expect(screen.getByTestId("p")).toHaveTextContent("3|c|America/Manaus");
  });
});
