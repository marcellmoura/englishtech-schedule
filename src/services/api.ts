import axios from "axios";

export const apiBaseURL = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, "");

export const api = axios.create({
  baseURL: apiBaseURL,
  timeout: 10000,
  headers: { "Content-Type": "application/json" },
});

api.interceptors.request.use((config) => {
  if (!apiBaseURL || !/^https?:\/\/[^\s]+$/.test(apiBaseURL)) {
    throw new Error("Configure EXPO_PUBLIC_API_URL com o endereço da API e reinicie o Expo.");
  }

  return config;
});

export function setApiToken(token: string | null) {
  if (token) {
    api.defaults.headers.common.Authorization = `Bearer ${token}`;
  } else {
    delete api.defaults.headers.common.Authorization;
  }
}

export function getApiErrorMessage(error: unknown, context: "login" | "agenda" = "login") {
  if (axios.isAxiosError(error)) {
    if (error.response?.status === 401) {
      return context === "login"
        ? "E-mail ou senha inválidos."
        : "Sua sessão expirou. Entre novamente.";
    }
    if (error.response?.status === 429) {
      return "Muitas tentativas. Aguarde antes de tentar novamente.";
    }
    if (error.response?.status === 400) {
      return context === "login"
        ? "Informe e-mail e senha válidos."
        : "Os dados da consulta são inválidos. Confira os filtros e tente novamente.";
    }
    if (error.response) {
      return "A API não conseguiu concluir o pedido. Tente novamente.";
    }
    if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT") {
      return "A API demorou para responder. Verifique a conexão e tente novamente.";
    }

    return "Não foi possível conectar à API. Confira se o servidor está ligado e se os aparelhos estão na mesma rede.";
  }

  return error instanceof Error
    ? error.message
    : context === "login"
      ? "Não foi possível entrar. Tente novamente."
      : "Não foi possível carregar a agenda. Tente novamente.";
}
