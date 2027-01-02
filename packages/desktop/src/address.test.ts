import { describe, expect, it } from "vitest";
import { DEFAULT_SERVER, isGame, serverFrom } from "./address";

describe("serverens adresse", () => {
  it("er produktionen, når intet er valgt", () => {
    expect(serverFrom(["OnlineRPG.exe"]).origin).toBe(DEFAULT_SERVER);
  });
  it("må være http på ens egen maskine, men ikke andre steder", () => {
    expect(serverFrom(["x", "--server=http://localhost:5173/"]).origin).toBe("http://localhost:5173");
    expect(() => serverFrom(["x", "--server=http://rpg.hookup.dk"])).toThrow();
    expect(() => serverFrom(["x", "--server=file:///c:/spil.html"])).toThrow();
  });
  it("slipper kun spillets egne sider ind i vinduet", () => {
    const server = new URL(DEFAULT_SERVER);
    expect(isGame("https://rpg.hookup.dk/?perf=1", server)).toBe(true);
    for (const other of ["https://rpg.hookup.dk.example.com/", "http://rpg.hookup.dk/", "file:///c:/x", "", "about:blank"]) {
      expect(isGame(other, server)).toBe(false);
    }
  });
});
