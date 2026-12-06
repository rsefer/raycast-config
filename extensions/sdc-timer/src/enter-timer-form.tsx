import { LaunchProps, Form, popToRoot, ActionPanel, Action, getPreferenceValues } from "@raycast/api";
import { logTime, formatDuration, minutesToMilliseconds } from "./Timer";
import { parseDuration } from "./duration";
import { useForm, FormValidation } from "@raycast/utils";

const preferences = getPreferenceValues<Preferences>();

interface SignUpFormValues {
  // Anything biz reads as a duration: 90, 30m, 1.5h, 1h30m, 1:30.
  duration: string;
  description: string;
}

export default function Command(context: LaunchProps) {
	let client = context.launchContext?.client;
	const { handleSubmit, itemProps } = useForm<SignUpFormValues>({
    onSubmit(values) {
      logTime(client.id, client.name, parseDuration(values.duration) ?? 0, { description: values.description });
    },
    validation: {
      duration: (value) => {
        if (!value || parseDuration(value) === null) {
          return "Use minutes (90) or something like 1h30m, 1.5h or 1:30. At most 24 hours.";
        }
      }
    }
  });
  return (
		<Form
			searchBarAccessory={
				<Form.LinkAccessory
					target={preferences.domain_frontend}
					text="Go to Biz"
				/>
			}
			actions={
				<ActionPanel>
					<Action.SubmitForm
						onSubmit={handleSubmit}
					/>
				</ActionPanel>
			}
		>
			<Form.Description
				title="Client"
				text={ client.name }
			/>
			<Form.Description
				title="Open Time"
				text={ formatDuration(minutesToMilliseconds(client.minutes), 'short') }
			/>
			<Form.Separator />
			<Form.TextField
				title="Duration"
				placeholder="60, 1h30m or 1.5h"
				autoFocus={true}
				{...itemProps.duration}
			/>
			<Form.TextField
				title="Description"
				placeholder="What you worked on (optional)"
				{...itemProps.description}
			/>
		</Form>
  );
}
