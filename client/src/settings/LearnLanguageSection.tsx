import { useId } from "react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Spinner } from "@/components/ui/spinner"
import {
  useLearnLanguageSettings,
  useSaveLearnLanguageSettings,
  useWordSources,
  type LearnLanguageSettings,
  type WordSources,
} from "./api"

export function LearnLanguageSection() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-2xl font-semibold text-strong-foreground">
          Learn Language
        </h1>
        <p className="text-muted-foreground">
          A film's words count as known when they are among your known words in
          Learn Language or on its cards of the chosen type in the ticked source
          groups.
        </p>
      </div>
      <Choices />
    </div>
  )
}

function Choices() {
  // Both load at once; neither waits for the other.
  const settings = useLearnLanguageSettings()
  const sources = useWordSources()

  // A failed refetch keeps the data shown, so only a first load can fail here.
  if (sources.data === undefined && sources.isError) {
    return (
      <Alert variant="destructive" className="max-w-xl">
        <AlertTitle>Learn Language cannot be reached</AlertTitle>
        <AlertDescription>Reload the page to try again.</AlertDescription>
      </Alert>
    )
  }
  if (settings.data === undefined && settings.isError) {
    return (
      <Alert variant="destructive" className="max-w-xl">
        <AlertTitle>Could not load the settings</AlertTitle>
        <AlertDescription>Reload the page to try again.</AlertDescription>
      </Alert>
    )
  }
  if (settings.data === undefined || sources.data === undefined) {
    return (
      <div className="flex justify-center p-12">
        <Spinner className="size-8" />
      </div>
    )
  }
  return <ChoiceForm settings={settings.data} sources={sources.data} />
}

function ChoiceForm({
  settings,
  sources,
}: {
  settings: LearnLanguageSettings
  sources: WordSources
}) {
  const save = useSaveLearnLanguageSettings()
  const groupIdPrefix = useId()
  const cardTypeId = useId()

  function toggleGroup(id: string, ticked: boolean) {
    // Built from the groups Learn Language lists, so a saved group it no
    // longer has is dropped.
    const sourceGroupIds = sources.sourceGroups
      .map((group) => group.id)
      .filter((groupId) =>
        groupId === id ? ticked : settings.sourceGroupIds.includes(groupId)
      )
    save.mutate({ ...settings, sourceGroupIds })
  }

  return (
    <div className="flex max-w-xl flex-col gap-6">
      <FieldSet>
        <FieldLegend variant="label">Source groups</FieldLegend>
        <div className="flex flex-col gap-3">
          {sources.sourceGroups.map((group) => (
            <Field key={group.id} orientation="horizontal">
              <Checkbox
                id={`${groupIdPrefix}-${group.id}`}
                checked={settings.sourceGroupIds.includes(group.id)}
                onCheckedChange={(checked) => toggleGroup(group.id, checked)}
              />
              <FieldLabel
                htmlFor={`${groupIdPrefix}-${group.id}`}
                className="font-normal"
              >
                {group.name}
              </FieldLabel>
            </Field>
          ))}
        </div>
      </FieldSet>
      <Field className="max-w-xs">
        <FieldLabel htmlFor={cardTypeId}>Card type</FieldLabel>
        <NativeSelect
          id={cardTypeId}
          className="w-full"
          value={settings.cardType}
          onChange={(event) =>
            save.mutate({ ...settings, cardType: event.target.value })
          }
        >
          {sources.cardTypes.map((cardType) => (
            <NativeSelectOption key={cardType} value={cardType}>
              {cardTypeName(cardType)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      {save.isError && (
        <Alert variant="destructive">
          <AlertTitle>Your change was not saved. Try again.</AlertTitle>
        </Alert>
      )}
    </div>
  )
}

/** "VOCABULARY" reads "Vocabulary". */
function cardTypeName(cardType: string): string {
  return cardType.charAt(0) + cardType.slice(1).toLowerCase()
}
