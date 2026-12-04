import { Action, ActionPanel, Alert, Color, Icon, List, Toast, confirmAlert, showToast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { PortProcess, Project, formatUptime, isProjectDirectory, listPortProcesses, processesInProject, projectLabel, stopProcess, tildify } from "./helpers/ports";

type Filter = "dev" | "all";

export default function Command() {
  const [filter, setFilter] = useState<Filter>("dev");
  const { data, isLoading, error, revalidate } = usePromise(listPortProcesses);

  const visible = useMemo(
    () => (data ?? []).filter((item) => filter === "all" || isProjectDirectory(item.cwd)),
    [data, filter],
  );
  const hidden = (data?.length ?? 0) - visible.length;

  const stop = async (item: PortProcess, force: boolean) => {
    if (force) {
      const confirmed = await confirmAlert({
        title: `Force quit ${item.command}?`,
        message: `Kill -9 process ${item.pid} on port ${item.port}. It gets no chance to clean up.`,
        primaryAction: { title: "Force Quit", style: Alert.ActionStyle.Destructive },
      });
      if (!confirmed) {
        return;
      }
    }
    const toast = await showToast({ style: Toast.Style.Animated, title: `Stopping ${item.command} on :${item.port}` });
    try {
      const gone = await stopProcess(item.pid, force);
      if (gone) {
        toast.style = Toast.Style.Success;
        toast.title = `Stopped ${item.command} on :${item.port}`;
      } else {
        toast.style = Toast.Style.Failure;
        toast.title = `${item.command} is still running`;
        toast.message = "It ignored the request to quit.";
        toast.primaryAction = { title: "Force Quit", onAction: () => stop(item, true) };
      }
    } catch (stopError) {
      const code = (stopError as NodeJS.ErrnoException).code;
      toast.style = Toast.Style.Failure;
      toast.title = code === "ESRCH" ? "Already stopped" : `Couldn't stop ${item.command}`;
      toast.message = code === "ESRCH" ? undefined : stopError instanceof Error ? stopError.message : String(stopError);
    }
    revalidate();
  };

  const stopProject = async (project: Project) => {
    const targets = processesInProject(data ?? [], project);
    const ports = (pid: number) => (data ?? []).filter((item) => item.pid === pid).map((item) => `:${item.port}`).join(", ");
    const confirmed = await confirmAlert({
      title: `Quit ${targets.length} ${targets.length === 1 ? "process" : "processes"} in ${project.name}?`,
      message: targets.map((item) => `${item.command} (${ports(item.pid)})`).join("\n"),
      primaryAction: { title: "Quit All", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) {
      return;
    }
    const toast = await showToast({ style: Toast.Style.Animated, title: `Stopping ${project.name}` });
    const results = await Promise.allSettled(targets.map((item) => stopProcess(item.pid)));
    // A process that was already gone (ESRCH) is as good as stopped.
    const stillRunning = results.filter(
      (result) => result.status === "fulfilled" ? !result.value : (result.reason as NodeJS.ErrnoException).code !== "ESRCH",
    ).length;
    if (stillRunning === 0) {
      toast.style = Toast.Style.Success;
      toast.title = `Stopped ${targets.length} ${targets.length === 1 ? "process" : "processes"} in ${project.name}`;
    } else {
      toast.style = Toast.Style.Failure;
      toast.title = `${stillRunning} of ${targets.length} still running`;
      toast.message = "Use Force Quit on the ones that ignored the request.";
    }
    revalidate();
  };

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search by port, process or project"
      searchBarAccessory={
        <List.Dropdown tooltip="Show" value={filter} onChange={(value) => setFilter(value as Filter)}>
          <List.Dropdown.Item title="Dev Servers" value="dev" />
          <List.Dropdown.Item title="Everything Listening" value="all" />
        </List.Dropdown>
      }
    >
      {visible.map((item) => {
        const url = `http://localhost:${item.port}`;
        return (
          <List.Item
            key={`${item.pid}-${item.port}`}
            icon={{ source: Icon.Network, tintColor: item.scope === "local" ? Color.Green : Color.Orange }}
            title={`:${item.port}`}
            subtitle={item.project ? `${item.command} · ${projectLabel(item.project, item.cwd)}` : item.command}
            keywords={[String(item.pid), item.args ?? "", item.cwd ?? "", item.project?.name ?? ""]}
            accessories={[
              ...(item.cwd && item.project ? [{ icon: Icon.Folder, tooltip: tildify(item.cwd) }] : []),
              ...(item.scope === "network" ? [{ tag: { value: "Network", color: Color.Orange }, tooltip: `Listening on ${item.address}, reachable from other devices` }] : []),
              { text: formatUptime(item.uptimeSeconds), tooltip: "Running for" },
            ]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open in Browser" url={url} />
                <Action
                  title="Quit Process"
                  icon={{ source: Icon.XMarkCircle, tintColor: Color.Red }}
                  shortcut={{ modifiers: ["ctrl"], key: "x" }}
                  onAction={() => stop(item, false)}
                />
                <Action
                  title="Force Quit Process"
                  icon={{ source: Icon.XMarkCircleFilled, tintColor: Color.Red }}
                  shortcut={{ modifiers: ["ctrl", "shift"], key: "x" }}
                  onAction={() => stop(item, true)}
                />
                {item.project && processesInProject(data ?? [], item.project).length > 1 && (
                  <Action
                    title={`Quit All in ${item.project.name}`}
                    icon={{ source: Icon.XMarkCircle, tintColor: Color.Red }}
                    shortcut={{ modifiers: ["ctrl", "opt"], key: "x" }}
                    onAction={() => stopProject(item.project!)}
                  />
                )}
                <ActionPanel.Section>
                  <Action.CopyToClipboard title="Copy URL" content={url} shortcut={{ modifiers: ["cmd"], key: "c" }} />
                  <Action.CopyToClipboard title="Copy Port" content={String(item.port)} shortcut={{ modifiers: ["cmd", "shift"], key: "c" }} />
                  <Action.CopyToClipboard title="Copy Process ID" content={String(item.pid)} />
                  {item.args && <Action.CopyToClipboard title="Copy Command Line" content={item.args} />}
                </ActionPanel.Section>
                {item.cwd && (
                  <ActionPanel.Section>
                    <Action.ShowInFinder title="Show Folder in Finder" path={item.cwd} shortcut={{ modifiers: ["cmd"], key: "f" }} />
                    <Action.OpenWith title="Open Folder With…" path={item.cwd} shortcut={{ modifiers: ["cmd"], key: "o" }} />
                  </ActionPanel.Section>
                )}
                <Action title="Refresh" icon={Icon.RotateClockwise} shortcut={{ modifiers: ["cmd"], key: "r" }} onAction={revalidate} />
              </ActionPanel>
            }
          />
        );
      })}
      <List.EmptyView
        icon={error ? Icon.Warning : Icon.Network}
        title={error ? "Couldn't list ports" : filter === "dev" && hidden > 0 ? "No dev servers running" : "Nothing is listening"}
        description={
          error
            ? error.message
            : filter === "dev" && hidden > 0
              ? `${hidden} other ${hidden === 1 ? "process is" : "processes are"} listening. Switch to Everything Listening to see ${hidden === 1 ? "it" : "them"}.`
              : "Start a local server and it will show up here."
        }
      />
    </List>
  );
}
