// ### ./src/services/database.service.ts ###

import pg from "pg";
import { assertProductionAllowed } from "./safety.service.js";

const { Pool } = pg;
let pool: pg.Pool | undefined;

function getPool(): pg.Pool {
    assertProductionAllowed();
    if (!pool) {
        pool = new Pool({
            host: process.env.DB_HOST,
            port: process.env.DB_PORT ? Number(process.env.DB_PORT) : undefined,
            user: process.env.DB_USER,
            password: process.env.DB_PASSWORD,
            database: process.env.DB_DATABASE,
            ssl: process.env.DB_SSL === "true",
        });
        pool.on("error", () => { /* Mantém o tratamento de erros ociosos do pool. */ });
    }
    return pool;
}

async function notifyDatabaseFailure(message: string): Promise<void> {
    assertProductionAllowed();
    const { sendMessageMain } = await import("../main.js");
    await sendMessageMain(message);
}

/**
 * @description Testa a conexão com o banco de dados usando variáveis de ambiente.
 * @returns Retorna true se a conexão for bem-sucedida, caso contrário, retorna false.
 */
export async function conectarAoBanco(): Promise<boolean> {
    assertProductionAllowed();
    const hostBanco = process.env.DB_HOST;
    const user = process.env.DB_USER;

    // console.log(`[database.js] Tentando conectar ao banco no host: ${hostBanco} com o usuário: ${user}`);
    let client: pg.PoolClient | undefined;

    try {
        client = await getPool().connect();
        return true;
    } catch (err: unknown) {
        const error = err as { message?: string };
        console.error(`[database.js] Erro ao conectar ao banco de dados: ${error?.message ?? String(err)}`);
        await notifyDatabaseFailure(`❌ Erro ao conectar ao banco de dados: ${error?.message ?? String(err)}`);
        return false;
    } finally {
        if (client) client.release();
    }
}

/**
 * @description Executa um comando SQL (query) no banco de dados.
 * @param sqlCommand - O comando SQL que vai ser executado. Use $1, $2 para parâmetros.
 * @param params - Array com os valores para substituir $1, $2, etc.
 * @returns Um array com as linhas retornadas pela query.
 */
export async function executarQueryInDb<T = Record<string, unknown>>(
    sqlCommand: string,
    params: unknown[] = []
): Promise<T[]> {
    assertProductionAllowed();
    let client: pg.PoolClient | undefined;

    try {
        client = await getPool().connect();
        const resultado = await client.query(sqlCommand, params);
        return resultado.rows as T[];
    } catch (err: unknown) {
        const error = err as { message?: string };
        console.error("❌ Erro ao executar comando no banco de dados:", error?.message ?? String(err));
        await notifyDatabaseFailure(`❌ Erro ao executar comando no banco de dados: ${error?.message ?? String(err)}`);
        throw err;
    } finally {
        if (client) client.release();
    }
}

/**
 * @description Executa uma transação no banco garantindo COMMIT/ROLLBACK no mesmo client.
 * @param fn - Função que recebe o client transacional.
 */
export async function executarTransacaoInDb<T>(
    fn: (client: pg.PoolClient) => Promise<T>
): Promise<T> {
    assertProductionAllowed();
    let client: pg.PoolClient | undefined;

    try {
        client = await getPool().connect();
        await client.query("BEGIN");
        const result = await fn(client);
        await client.query("COMMIT");
        return result;
    } catch (err: unknown) {
        if (client) {
            try { await client.query("ROLLBACK"); } catch { }
        }
        const error = err as { message?: string };
        console.error("❌ Erro em transação no banco:", error?.message ?? String(err));
        await notifyDatabaseFailure(`❌ Erro em transação no banco: ${error?.message ?? String(err)}`);
        throw err;
    } finally {
        if (client) client.release();
    }
}
