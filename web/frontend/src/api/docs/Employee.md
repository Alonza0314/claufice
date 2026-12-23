# Employee


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**id** | **string** | The folder name under office.root, also the tmux session name | [default to undefined]
**name** | **string** |  | [default to undefined]
**title** | **string** | The job title shown on the seat; empty if none | [default to undefined]
**permissionMode** | [**PermissionMode**](PermissionMode.md) |  | [default to undefined]
**sessionId** | **string** | The current claude session ID; empty before the first start | [default to undefined]
**lastEvent** | **string** | The last hook event (SessionStart, Stop, PermissionRequest, ...), or PermissionDecided after an approval was answered on the web; empty if none yet  | [default to undefined]
**lastEventDetail** | **string** | More about the last event: the notification_type of a Notification (permission_prompt, idle_prompt, elicitation_dialog, ...), the tool_name of PreToolUse / PostToolUse / PermissionRequest, allow or deny for PermissionDecided; empty otherwise  | [default to undefined]
**lastEventMessage** | **string** | The message of the last Notification (e.g. \&quot;Claude needs your permission to use Bash\&quot;), the summary of a PermissionRequest; empty otherwise  | [default to undefined]
**lastEventAt** | **string** |  | [optional] [default to undefined]
**running** | **boolean** | Whether the tmux session exists right now | [default to undefined]
**onDuty** | **boolean** | Whether the employee should be at work: set by start, cleared by stop, dismiss and claude exiting on its own (SessionEnd, reason not \&quot;clear\&quot;). onDuty without running means claude ended unexpectedly; the backend starts every onDuty employee again when it starts.  | [default to undefined]
**unseen** | **boolean** | Finished (Stop / StopFailure) while no terminal was open, and no terminal opened since  | [default to undefined]
**shells** | **Array&lt;number&gt;** | The numbers of the employee\&#39;s open shells (see /shells), smallest first | [default to undefined]
**createdAt** | **string** |  | [default to undefined]

## Example

```typescript
import { Employee } from './api';

const instance: Employee = {
    id,
    name,
    title,
    permissionMode,
    sessionId,
    lastEvent,
    lastEventDetail,
    lastEventMessage,
    lastEventAt,
    running,
    onDuty,
    unseen,
    shells,
    createdAt,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
