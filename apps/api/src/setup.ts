import { timingSafeEqual } from "node:crypto";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function normalise(code: string): string {
	return code.toUpperCase().replace(/-/g, "");
}

export function newSetupCode(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(12));
	const chars = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]);
	return [0, 4, 8].map((i) => chars.slice(i, i + 4).join("")).join("-");
}

export class SetupGate {
	#code: string | undefined;

	constructor(code?: string) {
		this.#code = code;
	}

	get code(): string | undefined {
		return this.#code;
	}

	matches(input: string): boolean {
		if (!this.#code) return false;
		const expected = Buffer.from(normalise(this.#code));
		const given = Buffer.from(normalise(input));
		return expected.length === given.length && timingSafeEqual(expected, given);
	}

	clear(): void {
		this.#code = undefined;
	}
}
