# Approval


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**id** | **string** |  | [default to undefined]
**employeeId** | **string** |  | [default to undefined]
**employeeName** | **string** |  | [default to undefined]
**toolName** | **string** |  | [default to undefined]
**summary** | **string** | One line (the Bash command, the file path, the URL, ...); may be empty | [default to undefined]
**toolInput** | **string** | The tool\&#39;s input as indented JSON text, at most 16 KB; plain text, never HTML | [default to undefined]
**createdAt** | **string** |  | [default to undefined]
**expiresAt** | **string** | After this the request goes back to the terminal only | [default to undefined]

## Example

```typescript
import { Approval } from './api';

const instance: Approval = {
    id,
    employeeId,
    employeeName,
    toolName,
    summary,
    toolInput,
    createdAt,
    expiresAt,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
