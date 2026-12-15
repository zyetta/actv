import { useRouteContext } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef, useState } from "react";

interface TurnstileApi {
	render(
		element: HTMLElement,
		options: {
			sitekey: string;
			callback: (token: string) => void;
			"expired-callback": () => void;
			"error-callback": () => void;
			action?: string;
		},
	): string;
	reset(widget: string): void;
	remove(widget: string): void;
}

declare global {
	interface Window {
		turnstile?: TurnstileApi;
	}
}

const SCRIPT =
	"https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

let loading: Promise<TurnstileApi> | undefined;

function loadTurnstile(): Promise<TurnstileApi> {
	if (window.turnstile) return Promise.resolve(window.turnstile);
	loading ??= new Promise((resolve, reject) => {
		const script = document.createElement("script");
		script.src = SCRIPT;
		script.async = true;
		script.onload = () =>
			window.turnstile
				? resolve(window.turnstile)
				: reject(new Error("Turnstile didn't load."));
		script.onerror = () => {
			loading = undefined;
			reject(new Error("Turnstile didn't load."));
		};
		document.head.append(script);
	});
	return loading;
}

// A token is good for one request, so the form bumps `generation` after each submit to get a fresh one.
export function Turnstile(props: {
	siteKey: string;
	action: string;
	generation: number;
	onToken: (token: string | undefined) => void;
}) {
	const holder = useRef<HTMLDivElement>(null);
	const widget = useRef<string | null>(null);
	const api = useRef<TurnstileApi | null>(null);
	const onToken = useRef(props.onToken);
	onToken.current = props.onToken;

	useEffect(() => {
		let cancelled = false;
		loadTurnstile()
			.then((turnstile) => {
				if (cancelled || !holder.current) return;
				api.current = turnstile;
				widget.current = turnstile.render(holder.current, {
					sitekey: props.siteKey,
					action: props.action,
					callback: (token) => onToken.current(token),
					"expired-callback": () => onToken.current(undefined),
					"error-callback": () => onToken.current(undefined),
				});
			})
			.catch(() => onToken.current(undefined));
		return () => {
			cancelled = true;
			if (widget.current) api.current?.remove(widget.current);
			widget.current = null;
		};
	}, [props.siteKey, props.action]);

	useEffect(() => {
		if (props.generation === 0 || !widget.current) return;
		onToken.current(undefined);
		api.current?.reset(widget.current);
	}, [props.generation]);

	return <div ref={holder} className="flex min-h-[65px] justify-center" />;
}

export interface Captcha {
	widget: ReactNode;
	ready: boolean;
	headers: Record<string, string>;
	renew: () => void;
}

export function useCaptcha(action: string): Captcha {
	const { shell } = useRouteContext({ from: "__root__" });
	const siteKey = shell.turnstileSiteKey;
	const [token, setToken] = useState<string | undefined>();
	const [generation, setGeneration] = useState(0);
	return {
		widget: siteKey ? (
			<Turnstile
				siteKey={siteKey}
				action={action}
				generation={generation}
				onToken={setToken}
			/>
		) : null,
		ready: !siteKey || Boolean(token),
		headers: token ? { "x-captcha-response": token } : {},
		renew: () => setGeneration((n) => n + 1),
	};
}
