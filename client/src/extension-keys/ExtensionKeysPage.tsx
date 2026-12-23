import { useId, useState, type FormEvent } from "react"
import { Key01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  useCreateExtensionKey,
  useExtensionKeys,
  useRevokeExtensionKey,
  type CreatedExtensionKey,
  type ExtensionKey,
} from "./api"

export function ExtensionKeysPage() {
  // Held only until the dialog closes: the key value is never shown again.
  const [created, setCreated] = useState<CreatedExtensionKey | null>(null)

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-2xl font-semibold text-strong-foreground">
          Extension keys
        </h1>
        <p className="text-muted-foreground">
          The browser extension sends captured films with one of these keys.
          Create one per browser, and revoke a key you no longer use.
        </p>
      </div>
      <CreateKeyForm onCreated={setCreated} />
      <KeyList />
      <CreatedKeyDialog created={created} onClose={() => setCreated(null)} />
    </div>
  )
}

function CreateKeyForm({
  onCreated,
}: {
  onCreated: (created: CreatedExtensionKey) => void
}) {
  const create = useCreateExtensionKey()
  const [name, setName] = useState("")
  const [nameError, setNameError] = useState<string | null>(null)
  const id = useId()
  const errorId = `${id}-error`

  function submit(event: FormEvent) {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) {
      setNameError("Enter a name for the key.")
      return
    }
    setNameError(null)
    create.mutate(trimmed, {
      onSuccess: (created) => {
        setName("")
        onCreated(created)
      },
    })
  }

  return (
    <form
      noValidate
      onSubmit={submit}
      aria-label="Create a key"
      className="flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-start gap-3">
        <Field data-invalid={nameError !== null} className="max-w-sm">
          <FieldLabel htmlFor={id}>Name</FieldLabel>
          <Input
            id={id}
            placeholder="For example Windows Chrome"
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={nameError !== null}
            aria-errormessage={nameError ? errorId : undefined}
          />
          <FieldError id={errorId}>{nameError}</FieldError>
        </Field>
        <Button type="submit" className="mt-7" disabled={create.isPending}>
          {create.isPending && <Spinner />}
          Create key
        </Button>
      </div>
      {create.isError && (
        <Alert variant="destructive" className="max-w-xl">
          <AlertTitle>Could not create the key</AlertTitle>
          <AlertDescription>Try again.</AlertDescription>
        </Alert>
      )}
    </form>
  )
}

function CreatedKeyDialog({
  created,
  onClose,
}: {
  created: CreatedExtensionKey | null
  onClose: () => void
}) {
  const [copied, setCopied] = useState(false)
  const keyId = useId()

  async function copy(key: string) {
    await navigator.clipboard.writeText(key)
    setCopied(true)
  }

  return (
    <Dialog
      open={created !== null}
      onOpenChange={(open) => {
        if (!open) {
          setCopied(false)
          onClose()
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Key created</DialogTitle>
          <DialogDescription>
            Copy this key into the extension's options now. It is not shown
            again.
          </DialogDescription>
        </DialogHeader>
        {created && (
          <Field>
            <FieldLabel htmlFor={keyId}>Key</FieldLabel>
            <div className="flex gap-2">
              <Input
                id={keyId}
                readOnly
                value={created.key}
                className="font-mono"
                onFocus={(event) => event.target.select()}
              />
              <Button variant="outline" onClick={() => copy(created.key)}>
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          </Field>
        )}
        <DialogFooter>
          <DialogClose render={<Button />}>Done</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function KeyList() {
  const keys = useExtensionKeys()
  const [revoking, setRevoking] = useState<ExtensionKey | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)

  if (keys.isPending) {
    return (
      <div className="flex justify-center p-12">
        <Spinner className="size-8" />
      </div>
    )
  }

  if (keys.isError) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Could not load the keys</AlertTitle>
        <AlertDescription>Reload the page to try again.</AlertDescription>
      </Alert>
    )
  }

  if (keys.data.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <HugeiconsIcon icon={Key01Icon} strokeWidth={2} />
          </EmptyMedia>
          <EmptyTitle>No extension keys yet</EmptyTitle>
          <EmptyDescription>
            Create a key, then enter it in the extension's options.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  function confirmRevoke(key: ExtensionKey) {
    setRevoking(key)
    setConfirmOpen(true)
  }

  // The same keys twice: a list of entries on a narrow screen, where four
  // columns don't fit, and a table from md up, where they line up.
  return (
    <>
      <ul aria-label="Extension keys" className="flex flex-col gap-3 md:hidden">
        {keys.data.map((key) => (
          <li
            key={key.id}
            className="flex flex-col gap-3 rounded-xl border p-4 text-sm"
          >
            <p className="font-medium break-words text-strong-foreground">
              {key.name}
            </p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              <dt className="text-muted-foreground">Created</dt>
              <dd>
                <DateTime value={key.createdAt} />
              </dd>
              <dt className="text-muted-foreground">Last used</dt>
              <dd>
                {key.lastUsedAt ? <DateTime value={key.lastUsedAt} /> : "Never"}
              </dd>
            </dl>
            <Button
              variant="outline"
              size="sm"
              className="self-start"
              onClick={() => confirmRevoke(key)}
            >
              Revoke
            </Button>
          </li>
        ))}
      </ul>
      <Table className="hidden md:table">
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Created</TableHead>
            <TableHead>Last used</TableHead>
            <TableHead>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {keys.data.map((key) => (
            <TableRow key={key.id}>
              <TableCell className="font-medium text-strong-foreground">
                {key.name}
              </TableCell>
              <TableCell>
                <DateTime value={key.createdAt} />
              </TableCell>
              <TableCell>
                {key.lastUsedAt ? <DateTime value={key.lastUsedAt} /> : "Never"}
              </TableCell>
              <TableCell className="text-right">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => confirmRevoke(key)}
                >
                  Revoke
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {revoking && (
        <RevokeDialog
          extensionKey={revoking}
          open={confirmOpen}
          onClose={() => setConfirmOpen(false)}
        />
      )}
    </>
  )
}

function RevokeDialog({
  extensionKey,
  open,
  onClose,
}: {
  extensionKey: ExtensionKey
  open: boolean
  onClose: () => void
}) {
  const revoke = useRevokeExtensionKey()

  return (
    <AlertDialog
      open={open}
      onOpenChange={(open) => {
        if (!open) {
          revoke.reset()
          onClose()
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Revoke {extensionKey.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            An extension that uses this key stops working at once. You can
            create a new key for it.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {revoke.isError && (
          <Alert variant="destructive">
            <AlertTitle>Could not revoke the key</AlertTitle>
            <AlertDescription>Try again.</AlertDescription>
          </Alert>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={revoke.isPending}
            onClick={() =>
              revoke.mutate(extensionKey.id, { onSuccess: onClose })
            }
          >
            {revoke.isPending && <Spinner />}
            Revoke key
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
})

function DateTime({ value }: { value: string }) {
  return <time dateTime={value}>{dateTimeFormat.format(new Date(value))}</time>
}
