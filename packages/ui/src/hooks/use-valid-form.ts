import { type FormEvent, useCallback, useState } from "react";

// Chrome keeps an autofilled value from scripts until the user interacts, so it reads as missing.
function autofilled(element: Element): boolean {
	for (const selector of [":autofill", ":-webkit-autofill"]) {
		try {
			if (element.matches(selector)) return true;
		} catch {}
	}
	return false;
}

function fieldsValid(form: HTMLFormElement): boolean {
	return Array.from(form.elements).every((element) => {
		const { validity } = element as HTMLInputElement;
		if (!validity || validity.valid) return true;
		return validity.valueMissing && autofilled(element);
	});
}

export function useValidForm(check?: (form: HTMLFormElement) => boolean) {
	const [valid, setValid] = useState(false);
	const evaluate = useCallback(
		(form: HTMLFormElement) =>
			setValid(fieldsValid(form) && (check ? check(form) : true)),
		[check],
	);
	const ref = useCallback(
		(form: HTMLFormElement | null) => {
			if (!form) return;
			evaluate(form);
			const timers = [200, 1000].map((ms) =>
				setTimeout(() => evaluate(form), ms),
			);
			return () => {
				for (const timer of timers) clearTimeout(timer);
			};
		},
		[evaluate],
	);
	const onChange = (event: FormEvent<HTMLFormElement>) =>
		evaluate(event.currentTarget);
	return { valid, formProps: { ref, onInput: onChange, onChange } };
}
