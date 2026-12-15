import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { useValidForm } from "./use-valid-form.ts";

afterEach(cleanup);

function Form({ check }: { check?: (form: HTMLFormElement) => boolean }) {
	const { valid, formProps } = useValidForm(check);
	return (
		<form {...formProps}>
			<input aria-label="name" name="name" required />
			<input aria-label="again" name="again" />
			<button type="submit" disabled={!valid}>
				Save
			</button>
		</form>
	);
}

test("the submit button is enabled only once the form is valid", () => {
	render(<Form />);
	const save = screen.getByRole("button", { name: "Save" });
	expect((save as HTMLButtonElement).disabled).toBe(true);
	fireEvent.input(screen.getByLabelText("name"), { target: { value: "x" } });
	expect((save as HTMLButtonElement).disabled).toBe(false);
	fireEvent.input(screen.getByLabelText("name"), { target: { value: "" } });
	expect((save as HTMLButtonElement).disabled).toBe(true);
});

test("an extra check can keep it disabled", () => {
	render(
		<Form
			check={(form) =>
				(form.elements.namedItem("name") as HTMLInputElement).value ===
				(form.elements.namedItem("again") as HTMLInputElement).value
			}
		/>,
	);
	const save = screen.getByRole("button", { name: "Save" });
	fireEvent.input(screen.getByLabelText("name"), { target: { value: "x" } });
	expect((save as HTMLButtonElement).disabled).toBe(true);
	fireEvent.input(screen.getByLabelText("again"), { target: { value: "x" } });
	expect((save as HTMLButtonElement).disabled).toBe(false);
});
