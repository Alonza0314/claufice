# DefaultApi

All URIs are relative to *http://localhost*

|Method | HTTP request | Description|
|------------- | ------------- | -------------|
|[**createEmployee**](#createemployee) | **POST** /api/employees | Hire an employee|
|[**createShell**](#createshell) | **POST** /api/employees/{id}/shells | Open a new shell|
|[**decideApproval**](#decideapproval) | **POST** /api/approvals/{approvalId} | Allow or deny a pending approval|
|[**deleteFormer**](#deleteformer) | **DELETE** /api/former/{formerId} | Delete for good|
|[**dismissEmployee**](#dismissemployee) | **POST** /api/employees/{id}/dismiss | Dismiss|
|[**endShell**](#endshell) | **DELETE** /api/employees/{id}/shells/{number} | End a shell|
|[**getEmployee**](#getemployee) | **GET** /api/employees/{id} | One employee|
|[**getMe**](#getme) | **GET** /api/me | The signed-in account|
|[**getProfile**](#getprofile) | **GET** /api/employees/{id}/profile | Profile|
|[**interruptEmployee**](#interruptemployee) | **POST** /api/employees/{id}/interrupt | Interrupt the current work|
|[**listApprovals**](#listapprovals) | **GET** /api/approvals | Pending approvals|
|[**listEmployees**](#listemployees) | **GET** /api/employees | List employees|
|[**listEvents**](#listevents) | **GET** /api/events | Recent activity|
|[**listFormer**](#listformer) | **GET** /api/former | Former employees|
|[**liveSocket**](#livesocket) | **GET** /api/live | Live changes (WebSocket)|
|[**login**](#login) | **POST** /api/login | Login|
|[**logout**](#logout) | **POST** /api/logout | Logout|
|[**refreshSession**](#refreshsession) | **POST** /api/auth/refresh | Renew the session|
|[**rehireEmployee**](#rehireemployee) | **POST** /api/former/{formerId}/rehire | Rehire|
|[**restartEmployee**](#restartemployee) | **POST** /api/employees/{id}/restart | Restart|
|[**shellSocket**](#shellsocket) | **GET** /api/employees/{id}/shells/{number} | One shell (WebSocket)|
|[**startEmployee**](#startemployee) | **POST** /api/employees/{id}/start | Start work|
|[**stopEmployee**](#stopemployee) | **POST** /api/employees/{id}/stop | Go off duty|
|[**terminalSocket**](#terminalsocket) | **GET** /api/employees/{id}/terminal | Web terminal (WebSocket)|
|[**updateProfile**](#updateprofile) | **PUT** /api/employees/{id}/profile | Edit the profile|

# **createEmployee**
> Employee createEmployee(createEmployeeRequest)

Creates the folder `<office.root>/<folder>` and the employee, then starts their claude session in tmux. The first start of a new folder asks whether to trust it: the user answers in the web terminal. 

### Example

```typescript
import {
    DefaultApi,
    Configuration,
    CreateEmployeeRequest
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

let createEmployeeRequest: CreateEmployeeRequest; //

const { status, data } = await apiInstance.createEmployee(
    createEmployeeRequest
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **createEmployeeRequest** | **CreateEmployeeRequest**|  | |


### Return type

**Employee**

### Authorization

[cookieAuth](../README.md#cookieAuth)

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**201** | Created and started |  -  |
|**400** | Bad Request |  -  |
|**401** | Not signed in, or the session expired |  -  |
|**403** | Missing or wrong X-CSRF-Token, or (WebSocket) a foreign Origin |  -  |
|**409** | The folder or the employee already exists, or office.maxActive is reached |  -  |
|**500** | Internal Server Error |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **createShell**
> Shell createShell()

Starts a new shell for the employee: the user\'s $SHELL in the employee\'s folder, in a tmux session apart from claude (see docs/claude-office/shell.md). Numbered from 1, the largest open number + 1. At most 10 per employee. 

### Example

```typescript
import {
    DefaultApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

let id: string; //The employee\'s folder name (default to undefined)

const { status, data } = await apiInstance.createShell(
    id
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **id** | [**string**] | The employee\&#39;s folder name | defaults to undefined|


### Return type

**Shell**

### Authorization

[cookieAuth](../README.md#cookieAuth)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**201** | Started |  -  |
|**401** | Not signed in, or the session expired |  -  |
|**403** | Missing or wrong X-CSRF-Token, or (WebSocket) a foreign Origin |  -  |
|**404** | No such employee |  -  |
|**409** | The employee already has 10 shells |  -  |
|**500** | Internal Server Error |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **decideApproval**
> decideApproval(approvalDecision)

Answers the waiting PermissionRequest hook. 404 when it is gone: answered in the terminal, expired, or the employee went off duty. 

### Example

```typescript
import {
    DefaultApi,
    Configuration,
    ApprovalDecision
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

let approvalId: string; // (default to undefined)
let approvalDecision: ApprovalDecision; //

const { status, data } = await apiInstance.decideApproval(
    approvalId,
    approvalDecision
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **approvalDecision** | **ApprovalDecision**|  | |
| **approvalId** | [**string**] |  | defaults to undefined|


### Return type

void (empty response body)

### Authorization

[cookieAuth](../README.md#cookieAuth)

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**204** | Answered |  -  |
|**400** | Bad Request |  -  |
|**401** | Not signed in, or the session expired |  -  |
|**403** | Missing or wrong X-CSRF-Token, or (WebSocket) a foreign Origin |  -  |
|**404** | Already answered or expired |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **deleteFormer**
> deleteFormer(deleteFormerRequest)

Deletes the folder for good. `confirm` must be the employee\'s folder name (employeeId). With `purgeTranscripts`, also deletes claude\'s transcripts of that folder (`~/.claude/projects/<folder path>`); refused (409) while a current employee or another former employee uses the same folder name (they share those transcripts). 

### Example

```typescript
import {
    DefaultApi,
    Configuration,
    DeleteFormerRequest
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

let formerId: string; //The former employee\'s folder name under .former (default to undefined)
let deleteFormerRequest: DeleteFormerRequest; //

const { status, data } = await apiInstance.deleteFormer(
    formerId,
    deleteFormerRequest
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **deleteFormerRequest** | **DeleteFormerRequest**|  | |
| **formerId** | [**string**] | The former employee\&#39;s folder name under .former | defaults to undefined|


### Return type

void (empty response body)

### Authorization

[cookieAuth](../README.md#cookieAuth)

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**204** | Deleted |  -  |
|**400** | Bad Request |  -  |
|**401** | Not signed in, or the session expired |  -  |
|**403** | Missing or wrong X-CSRF-Token, or (WebSocket) a foreign Origin |  -  |
|**404** | No such employee |  -  |
|**409** | Transcripts are shared with a current or another former employee |  -  |
|**500** | Internal Server Error |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **dismissEmployee**
> FormerEmployee dismissEmployee()

Stops the session (as stop), moves the folder to `<office.root>/.former/<formerId>` (formerId = `<id>-<YYYYMMDD-HHMMSS>`) and turns the employee into a former employee. Nothing is deleted. 

### Example

```typescript
import {
    DefaultApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

let id: string; //The employee\'s folder name (default to undefined)

const { status, data } = await apiInstance.dismissEmployee(
    id
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **id** | [**string**] | The employee\&#39;s folder name | defaults to undefined|


### Return type

**FormerEmployee**

### Authorization

[cookieAuth](../README.md#cookieAuth)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**200** | OK |  -  |
|**401** | Not signed in, or the session expired |  -  |
|**403** | Missing or wrong X-CSRF-Token, or (WebSocket) a foreign Origin |  -  |
|**404** | No such employee |  -  |
|**500** | Internal Server Error |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **endShell**
> endShell()

Kills the shell\'s tmux session; 204 also when it is gone.

### Example

```typescript
import {
    DefaultApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

let id: string; //The employee\'s folder name (default to undefined)
let number: number; //The shell\'s number (default to undefined)

const { status, data } = await apiInstance.endShell(
    id,
    number
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **id** | [**string**] | The employee\&#39;s folder name | defaults to undefined|
| **number** | [**number**] | The shell\&#39;s number | defaults to undefined|


### Return type

void (empty response body)

### Authorization

[cookieAuth](../README.md#cookieAuth)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**204** | Ended (or it was gone) |  -  |
|**401** | Not signed in, or the session expired |  -  |
|**403** | Missing or wrong X-CSRF-Token, or (WebSocket) a foreign Origin |  -  |
|**404** | No such employee |  -  |
|**500** | Internal Server Error |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **getEmployee**
> Employee getEmployee()


### Example

```typescript
import {
    DefaultApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

let id: string; //The employee\'s folder name (default to undefined)

const { status, data } = await apiInstance.getEmployee(
    id
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **id** | [**string**] | The employee\&#39;s folder name | defaults to undefined|


### Return type

**Employee**

### Authorization

[cookieAuth](../README.md#cookieAuth)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**200** | OK |  -  |
|**401** | Not signed in, or the session expired |  -  |
|**404** | No such employee |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **getMe**
> MeResponse getMe()

An example of a route behind the session (the auth middleware).

### Example

```typescript
import {
    DefaultApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

const { status, data } = await apiInstance.getMe();
```

### Parameters
This endpoint does not have any parameters.


### Return type

**MeResponse**

### Authorization

[cookieAuth](../README.md#cookieAuth)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**200** | OK |  -  |
|**401** | Not signed in, or the session expired |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **getProfile**
> Profile getProfile()

The name, title and the job description: the content of `<office.root>/<id>/CLAUDE.md` (\"\" when there is no such file). 

### Example

```typescript
import {
    DefaultApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

let id: string; //The employee\'s folder name (default to undefined)

const { status, data } = await apiInstance.getProfile(
    id
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **id** | [**string**] | The employee\&#39;s folder name | defaults to undefined|


### Return type

**Profile**

### Authorization

[cookieAuth](../README.md#cookieAuth)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**200** | OK |  -  |
|**401** | Not signed in, or the session expired |  -  |
|**404** | No such employee |  -  |
|**500** | Internal Server Error |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **interruptEmployee**
> MessageResponse interruptEmployee()

Sends Esc to the session: claude stops what it is doing; the session stays. 

### Example

```typescript
import {
    DefaultApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

let id: string; //The employee\'s folder name (default to undefined)

const { status, data } = await apiInstance.interruptEmployee(
    id
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **id** | [**string**] | The employee\&#39;s folder name | defaults to undefined|


### Return type

**MessageResponse**

### Authorization

[cookieAuth](../README.md#cookieAuth)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**200** | OK |  -  |
|**401** | Not signed in, or the session expired |  -  |
|**403** | Missing or wrong X-CSRF-Token, or (WebSocket) a foreign Origin |  -  |
|**404** | No such employee |  -  |
|**409** | Not running |  -  |
|**500** | Internal Server Error |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **listApprovals**
> ApprovalList listApprovals()

Permission requests the employees\' claude sessions are waiting on (PermissionRequest hook), oldest first. Each is also answerable in the employee\'s terminal. Kept in memory only. 

### Example

```typescript
import {
    DefaultApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

const { status, data } = await apiInstance.listApprovals();
```

### Parameters
This endpoint does not have any parameters.


### Return type

**ApprovalList**

### Authorization

[cookieAuth](../README.md#cookieAuth)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**200** | OK |  -  |
|**401** | Not signed in, or the session expired |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **listEmployees**
> EmployeeList listEmployees()

Every employee, oldest first. `running` is asked from tmux on each call.

### Example

```typescript
import {
    DefaultApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

const { status, data } = await apiInstance.listEmployees();
```

### Parameters
This endpoint does not have any parameters.


### Return type

**EmployeeList**

### Authorization

[cookieAuth](../README.md#cookieAuth)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**200** | OK |  -  |
|**401** | Not signed in, or the session expired |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **listEvents**
> ActivityEventList listEvents()

The office\'s activity log, newest first (the last 500 are kept).

### Example

```typescript
import {
    DefaultApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

let limit: number; // (optional) (default to 50)

const { status, data } = await apiInstance.listEvents(
    limit
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **limit** | [**number**] |  | (optional) defaults to 50|


### Return type

**ActivityEventList**

### Authorization

[cookieAuth](../README.md#cookieAuth)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**200** | OK |  -  |
|**400** | Bad Request |  -  |
|**401** | Not signed in, or the session expired |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **listFormer**
> FormerList listFormer()

Every dismissed employee, most recently dismissed first.

### Example

```typescript
import {
    DefaultApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

const { status, data } = await apiInstance.listFormer();
```

### Parameters
This endpoint does not have any parameters.


### Return type

**FormerList**

### Authorization

[cookieAuth](../README.md#cookieAuth)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**200** | OK |  -  |
|**401** | Not signed in, or the session expired |  -  |
|**500** | Internal Server Error |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **liveSocket**
> liveSocket()

Upgrades to a WebSocket that tells the browser what changed (see docs/claude-office/phase3.md). Server to browser only: text frames `{\"type\":\"changed\",\"topics\":[\"employees\",\"approvals\",\"events\"]}`, coalesced to at most one every 200 ms; then read those APIs again. The Origin must be this site. Not for the generated client. 

### Example

```typescript
import {
    DefaultApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

const { status, data } = await apiInstance.liveSocket();
```

### Parameters
This endpoint does not have any parameters.


### Return type

void (empty response body)

### Authorization

[cookieAuth](../README.md#cookieAuth)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**101** | Switching Protocols |  -  |
|**401** | Not signed in, or the session expired |  -  |
|**403** | Missing or wrong X-CSRF-Token, or (WebSocket) a foreign Origin |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **login**
> LoginResponse login(loginRequest)

Signs in and sets the session cookies (see the API description).

### Example

```typescript
import {
    DefaultApi,
    Configuration,
    LoginRequest
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

let loginRequest: LoginRequest; //

const { status, data } = await apiInstance.login(
    loginRequest
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **loginRequest** | **LoginRequest**|  | |


### Return type

**LoginResponse**

### Authorization

No authorization required

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**200** | OK |  -  |
|**400** | Bad Request |  -  |
|**401** | Wrong username or password |  -  |
|**403** | Missing X-CSRF-Token header |  -  |
|**429** | Too many attempts: from this client IP (every attempt) or for this username (failed attempts). Retry-After says when to try again.  |  * Retry-After - Seconds to wait <br>  |
|**500** | Internal Server Error |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **logout**
> logout()

Deletes this browser\'s session cookies. Needs no valid session. The tokens stay valid until they expire (nothing is stored server-side). 

### Example

```typescript
import {
    DefaultApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

const { status, data } = await apiInstance.logout();
```

### Parameters
This endpoint does not have any parameters.


### Return type

void (empty response body)

### Authorization

No authorization required

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**204** | No Content |  -  |
|**403** | Missing X-CSRF-Token header |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **refreshSession**
> LoginResponse refreshSession()

Trades the refresh cookie for a new set of session cookies. The page calls it when a request answers 401, then retries that request once. 

### Example

```typescript
import {
    DefaultApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

const { status, data } = await apiInstance.refreshSession();
```

### Parameters
This endpoint does not have any parameters.


### Return type

**LoginResponse**

### Authorization

No authorization required

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**200** | Renewed |  -  |
|**401** | No, an invalid or an expired refresh token (the cookies are deleted) |  -  |
|**403** | Missing or wrong X-CSRF-Token |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **rehireEmployee**
> Employee rehireEmployee()

Moves the folder back to `<office.root>/<employeeId>` (claude keys its transcripts by that path), makes it an employee again with the same conversation, and starts it. 409 when that id or folder is taken. If the start fails, the employee is still rehired (500 with a message); when office.maxActive is reached, still rehired but off duty (409 with a message). 

### Example

```typescript
import {
    DefaultApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

let formerId: string; //The former employee\'s folder name under .former (default to undefined)

const { status, data } = await apiInstance.rehireEmployee(
    formerId
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **formerId** | [**string**] | The former employee\&#39;s folder name under .former | defaults to undefined|


### Return type

**Employee**

### Authorization

[cookieAuth](../README.md#cookieAuth)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**200** | OK |  -  |
|**401** | Not signed in, or the session expired |  -  |
|**403** | Missing or wrong X-CSRF-Token, or (WebSocket) a foreign Origin |  -  |
|**404** | No such employee |  -  |
|**409** | The employee id or folder is taken |  -  |
|**500** | Internal Server Error |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **restartEmployee**
> Employee restartEmployee()

Stop (if running), then start again resuming the same conversation. 

### Example

```typescript
import {
    DefaultApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

let id: string; //The employee\'s folder name (default to undefined)

const { status, data } = await apiInstance.restartEmployee(
    id
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **id** | [**string**] | The employee\&#39;s folder name | defaults to undefined|


### Return type

**Employee**

### Authorization

[cookieAuth](../README.md#cookieAuth)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**200** | OK |  -  |
|**401** | Not signed in, or the session expired |  -  |
|**403** | Missing or wrong X-CSRF-Token, or (WebSocket) a foreign Origin |  -  |
|**404** | No such employee |  -  |
|**500** | Internal Server Error |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **shellSocket**
> shellSocket()

Upgrades to a WebSocket attached to the shell. Same frames as the terminal WebSocket. A shell that is gone closes the socket right away with 1000 \"session ended\", as when it exits. The Origin must be this site. Not for the generated client. 

### Example

```typescript
import {
    DefaultApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

let id: string; //The employee\'s folder name (default to undefined)
let number: number; //The shell\'s number (default to undefined)

const { status, data } = await apiInstance.shellSocket(
    id,
    number
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **id** | [**string**] | The employee\&#39;s folder name | defaults to undefined|
| **number** | [**number**] | The shell\&#39;s number | defaults to undefined|


### Return type

void (empty response body)

### Authorization

[cookieAuth](../README.md#cookieAuth)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**101** | Switching Protocols |  -  |
|**401** | Not signed in, or the session expired |  -  |
|**403** | Missing or wrong X-CSRF-Token, or (WebSocket) a foreign Origin |  -  |
|**404** | No such employee |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **startEmployee**
> Employee startEmployee()

Runs claude in the employee\'s tmux session: `--session-id` the first time, `--resume` with the current session ID afterwards. 

### Example

```typescript
import {
    DefaultApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

let id: string; //The employee\'s folder name (default to undefined)

const { status, data } = await apiInstance.startEmployee(
    id
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **id** | [**string**] | The employee\&#39;s folder name | defaults to undefined|


### Return type

**Employee**

### Authorization

[cookieAuth](../README.md#cookieAuth)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**200** | Started |  -  |
|**401** | Not signed in, or the session expired |  -  |
|**403** | Missing or wrong X-CSRF-Token, or (WebSocket) a foreign Origin |  -  |
|**404** | No such employee |  -  |
|**409** | Already running, or office.maxActive is reached |  -  |
|**500** | Internal Server Error |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **stopEmployee**
> Employee stopEmployee()

Ends the employee\'s claude session and keeps the conversation (the next start resumes it): Esc, then Ctrl+C twice (claude exits cleanly, even with text in the input box); the tmux session is killed if claude is still there after 5 s. Sets onDuty false. Not running: just onDuty false. 

### Example

```typescript
import {
    DefaultApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

let id: string; //The employee\'s folder name (default to undefined)

const { status, data } = await apiInstance.stopEmployee(
    id
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **id** | [**string**] | The employee\&#39;s folder name | defaults to undefined|


### Return type

**Employee**

### Authorization

[cookieAuth](../README.md#cookieAuth)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**200** | OK |  -  |
|**401** | Not signed in, or the session expired |  -  |
|**403** | Missing or wrong X-CSRF-Token, or (WebSocket) a foreign Origin |  -  |
|**404** | No such employee |  -  |
|**500** | Internal Server Error |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **terminalSocket**
> terminalSocket()

Upgrades to a WebSocket attached to the employee\'s tmux session (see docs/claude-office/phase1.md). Server to browser: binary frames, raw terminal output. Browser to server: text frames, `{\"type\":\"input\",\"data\":\"...\"}` or `{\"type\":\"resize\",\"cols\":N,\"rows\":N}`. The Origin must be this site. Not for the generated client. 

### Example

```typescript
import {
    DefaultApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

let id: string; //The employee\'s folder name (default to undefined)

const { status, data } = await apiInstance.terminalSocket(
    id
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **id** | [**string**] | The employee\&#39;s folder name | defaults to undefined|


### Return type

void (empty response body)

### Authorization

[cookieAuth](../README.md#cookieAuth)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**101** | Switching Protocols |  -  |
|**401** | Not signed in, or the session expired |  -  |
|**403** | Missing or wrong X-CSRF-Token, or (WebSocket) a foreign Origin |  -  |
|**404** | No such employee |  -  |
|**409** | Not running |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **updateProfile**
> Profile updateProfile(profile)

Saves name and title, and writes instructions to `<office.root>/<id>/CLAUDE.md` (an empty one deletes the file). claude reads CLAUDE.md when a session starts: restart to apply it. 

### Example

```typescript
import {
    DefaultApi,
    Configuration,
    Profile
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

let id: string; //The employee\'s folder name (default to undefined)
let profile: Profile; //

const { status, data } = await apiInstance.updateProfile(
    id,
    profile
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **profile** | **Profile**|  | |
| **id** | [**string**] | The employee\&#39;s folder name | defaults to undefined|


### Return type

**Profile**

### Authorization

[cookieAuth](../README.md#cookieAuth)

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**200** | OK |  -  |
|**400** | Bad Request |  -  |
|**401** | Not signed in, or the session expired |  -  |
|**403** | Missing or wrong X-CSRF-Token, or (WebSocket) a foreign Origin |  -  |
|**404** | No such employee |  -  |
|**500** | Internal Server Error |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

