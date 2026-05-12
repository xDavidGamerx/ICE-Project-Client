"use client";

import { FormEvent, useState } from "react";
import { IceClientBrand, normalizeClientBrand } from "../lib/jwtConfig";

type LoginResponse = {
  token: string;
  tokenType: "Bearer";
  playerUuid: string;
  username: string;
};

const clientBrandOptions: IceClientBrand[] = ["ICE-WEB", "ICE-1.8.8", "ICE-1.21"];

export function LoginForm() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [clientBrand, setClientBrand] = useState<IceClientBrand>("ICE-WEB");
  const [session, setSession] = useState<LoginResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSession(null);
    setIsSubmitting(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username,
          password,
          clientBrand: normalizeClientBrand(clientBrand)
        })
      });

      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.error || "Login failed");
      }

      setSession(payload as LoginResponse);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Login failed");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form className="login-panel" onSubmit={handleSubmit}>
      <label>
        Usuario
        <input
          autoComplete="username"
          maxLength={16}
          minLength={3}
          name="username"
          onChange={(event) => setUsername(event.target.value)}
          required
          value={username}
        />
      </label>

      <label>
        Password
        <input
          autoComplete="current-password"
          minLength={8}
          name="password"
          onChange={(event) => setPassword(event.target.value)}
          required
          type="password"
          value={password}
        />
      </label>

      <label>
        Client Brand
        <select
          name="clientBrand"
          onChange={(event) => setClientBrand(normalizeClientBrand(event.target.value))}
          value={clientBrand}
        >
          {clientBrandOptions.map((brand) => (
            <option key={brand} value={brand}>
              {brand}
            </option>
          ))}
        </select>
      </label>

      <button disabled={isSubmitting} type="submit">
        {isSubmitting ? "Validando..." : "Login"}
      </button>

      {error ? <p className="error">{error}</p> : null}
      {session ? (
        <output>
          JWT emitido para {session.username} ({session.playerUuid})
        </output>
      ) : null}
    </form>
  );
}
