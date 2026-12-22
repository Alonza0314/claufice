# Employee


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**id** | **string** | The folder name under office.root, also the tmux session name | [default to undefined]
**name** | **string** |  | [default to undefined]
**permissionMode** | [**PermissionMode**](PermissionMode.md) |  | [default to undefined]
**sessionId** | **string** | The current claude session ID; empty before the first start | [default to undefined]
**lastEvent** | **string** | The last hook event (SessionStart, Stop, ...); empty if none yet | [default to undefined]
**lastEventAt** | **string** |  | [optional] [default to undefined]
**running** | **boolean** | Whether the tmux session exists right now | [default to undefined]
**createdAt** | **string** |  | [default to undefined]

## Example

```typescript
import { Employee } from './api';

const instance: Employee = {
    id,
    name,
    permissionMode,
    sessionId,
    lastEvent,
    lastEventAt,
    running,
    createdAt,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
