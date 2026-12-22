# FormerEmployee


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**id** | **string** | The folder name under &#x60;&lt;office.root&gt;/.former&#x60; | [default to undefined]
**employeeId** | **string** | The folder name it had (and gets back when rehired) | [default to undefined]
**name** | **string** |  | [default to undefined]
**title** | **string** |  | [default to undefined]
**permissionMode** | [**PermissionMode**](PermissionMode.md) |  | [default to undefined]
**sessionId** | **string** |  | [default to undefined]
**createdAt** | **string** |  | [default to undefined]
**dismissedAt** | **string** |  | [default to undefined]
**sizeBytes** | **number** | Size of the folder (computed when listed) | [default to undefined]
**canRehire** | **boolean** | Whether employeeId and its folder are free | [default to undefined]

## Example

```typescript
import { FormerEmployee } from './api';

const instance: FormerEmployee = {
    id,
    employeeId,
    name,
    title,
    permissionMode,
    sessionId,
    createdAt,
    dismissedAt,
    sizeBytes,
    canRehire,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
