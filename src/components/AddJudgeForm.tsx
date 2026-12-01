"use client";

import { useActionState } from "react";
import { Gavel } from "lucide-react";
import { addJudge, type FormState } from "@/app/actions";
import { FormMessage } from "./FormMessage";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";

export function AddJudgeForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(addJudge, undefined);
  return (
    <form action={action} className="grid max-w-md gap-4">
      <Label>
        Name <Input name="name" required maxLength={40} />
      </Label>
      <Label>
        Google email <Input name="email" type="email" required />
      </Label>
      <Button type="submit" disabled={pending} className="justify-self-start">
        <Gavel />
        Add guest judge
      </Button>
      <FormMessage state={state} />
    </form>
  );
}
