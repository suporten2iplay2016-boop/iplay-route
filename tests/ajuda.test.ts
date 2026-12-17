import { describe, it, expect } from "vitest";
import { answer, findPoints, textoChamado, textoGuia } from "../src/ajuda/search";
import { GUIAS, PONTOS } from "../src/ajuda/seed";

const ids = (q: string) => answer(q, GUIAS, PONTOS).guias.map(h => h.item.id);

describe("assistente da Central de ajuda", () => {
  it("entende perguntas sobre pagamento recorrente com palavras diferentes", () => {
    for (const q of ["Como o cliente desativa o pagamento recorrente?", "cliente quer tirar o débito automático do cartão", "cancelar recorrência", "como parar a cobrança automática"])
      expect(ids(q)[0], q).toBe("cancelar_recorrencia");
  });
  it("leva falta de energia ao guia da Enel", () => {
    for (const q of ["POP sem luz, o que faço?", "como abrir chamado de falta de energia", "caiu a energia da torre"]) {
      const r = answer(q, GUIAS, PONTOS);
      expect(r.guias[0]?.item.id, q).toBe("chamado_enel");
      expect(r.enel).toBe(true);
    }
  });
  it("acha o ponto pelo nome ou pelo número", () => {
    expect(findPoints("qual a UC do POP Brotas?", PONTOS).map(p => p.id)).toEqual(["pop_brotas"]);
    expect(findPoints("lolaia caiu", PONTOS).map(p => p.id)).toEqual(["pop_lolaia"]);
    expect(findPoints("de quem é a 63645215", PONTOS).map(p => p.id)).toEqual(["pop_mandacaru"]);
    expect(findPoints("unidade do escritório", PONTOS)).toEqual([]); // "escritório" sozinho é genérico demais
  });
  it("não inventa resposta para o que não está cadastrado", () => {
    expect(answer("como configurar a ONU Huawei", GUIAS, PONTOS).vazio).toBe(true);
    expect(answer("", GUIAS, PONTOS).vazio).toBe(true);
  });
  it("gera os textos para copiar", () => {
    const t = textoChamado(PONTOS.find(p => p.id === "pop_brotas")!);
    expect(t).toContain("Unidade consumidora (UC): 9121604"); expect(t).toContain("CNPJ: 24.057.532/0001-23");
    expect(textoChamado(PONTOS.find(p => p.id === "garagem_iplay")!)).toContain("CPF: 040.697.354-70");
    expect(textoGuia(GUIAS[0])).toMatch(/^\*Desativar o pagamento recorrente/);
  });
});
