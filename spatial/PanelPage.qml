import QtQuick

Glass {
    id: root
    required property var state
    required property color ink
    required property color sub
    property string page: ""
    readonly property bool ready: body.status===Loader.Ready
    signal request(string command)
    onPageChanged: if(page==="bench" && !state.benchAvailable && !state.benchBusy) request("bench:refresh")
    width: Math.min(parent.width-40,720)
    height: Math.min(parent.height-150,600)
    visible: page.length>0

    Column {
        anchors.fill: parent
        anchors.margins: 22
        spacing: 14
        Row {
            width:parent.width
            spacing:10
            Action {label:"‹";ink:root.ink;implicitWidth:40;onInvoked:root.page=""}
            Text {
                width:parent.width-60
                anchors.verticalCenter:parent.verticalCenter
                text:({
                    home:"工程概览",circuit:"电路与元件",sequence:"测试序列",report:"调试报告",
                    pilot:"AI 调试向导",bench:"仪器管理",device:"仪器设置",settings:"工作台设置",
                    wave:"波形工作台"
                })[root.page] || root.page
                color:root.ink;font.pixelSize:21;font.weight:Font.DemiBold
            }
        }
        Rectangle {width:parent.width;height:1;color:Qt.alpha(root.sub,.22)}
        Loader {
            id:body
            width:parent.width;height:parent.height-64
            sourceComponent: {
                switch(root.page){
                case "report":return report
                case "sequence":return sequence
                case "device":return device
                case "bench":return bench
                case "circuit":return circuit
                case "settings":return settings
                case "home":return home
                case "pilot":return pilot
                default:return launch
                }
            }
        }
    }
    Component {
        id: report
        Column {
            id:reportPage
            spacing:12
            property bool allRecords:false
            property var rows: allRecords?(root.state.allRecords||[]):(root.state.records||[])
            property var counts: allRecords?(root.state.allSummary||[]):(root.state.summary||[])
            Row {
                spacing:10
                Repeater {
                    model:reportPage.counts
                    Rectangle {
                        required property var modelData
                        width:153;height:74;radius:16;color:Qt.alpha(root.ink,.055)
                        Text {anchors.centerIn:parent;text:modelData.count+"\n"+modelData.name;color:root.ink;textFormat:Text.PlainText;horizontalAlignment:Text.AlignHCenter;font.pixelSize:14}
                    }
                }
            }
            Row {spacing:6
                Action {label:"本轮";ink:root.ink;active:!reportPage.allRecords;onInvoked:reportPage.allRecords=false}
                Action {label:"全部记录";ink:root.ink;active:reportPage.allRecords;onInvoked:reportPage.allRecords=true}
                Text {text:reportPage.rows.length+" 条记录 · 点击步骤可定位";color:root.sub;font.pixelSize:12;anchors.verticalCenter:parent.verticalCenter}
            }
            ListView {
                width:parent.width;height:parent.height-110;clip:true;spacing:5
                model:reportPage.rows
                delegate:Rectangle {
                    required property var modelData
                    width:ListView.view.width;height:54;radius:13
                    color:Qt.alpha(root.ink,.055)
                    Row {
                        anchors.fill:parent;anchors.margins:12;spacing:10
                        Column {
                            width:parent.width-150
                            Text {text:modelData.title;textFormat:Text.PlainText;color:root.ink;font.pixelSize:14;font.weight:Font.Medium;elide:Text.ElideRight;width:parent.width}
                            Text {text:modelData.point+" · "+modelData.mode+" · "+modelData.when;color:root.sub;font.pixelSize:11;elide:Text.ElideRight;width:parent.width}
                        }
                        Text {text:modelData.value+" "+modelData.unit;color:root.ink;font.pixelSize:14;font.weight:Font.DemiBold;anchors.verticalCenter:parent.verticalCenter}
                        Text {text:modelData.verdict;color:modelData.verdict==="异常"?"#ff776e":"#42c99b";font.pixelSize:12;anchors.verticalCenter:parent.verticalCenter}
                    }
                    HoverHandler {id:hover;cursorShape:Qt.PointingHandCursor}
                    TapHandler {onTapped:root.request("native:step:"+modelData.index)}
                }
            }
            Row {
                spacing:8
                Action {label:"导出 CSV";ink:root.ink;active:true;onInvoked:root.request("native:report:export:csv:"+(reportPage.allRecords?"all":"round"))}
                Action {label:"Excel";ink:root.ink;onInvoked:root.request("native:report:export:excel:"+(reportPage.allRecords?"all":"round"))}
                Action {label:"打印 / PDF";ink:root.ink;onInvoked:root.request("native:report:export:print:"+(reportPage.allRecords?"all":"round"))}
            }
        }
    }
    Component {
        id: sequence
        Column {
            id:sequencePage
            spacing:8
            property var ordered: root.state.sequence || (root.state.steps || []).map(s=>s.id)
            function move(from,to) {
                if(to<0||to>=ordered.length)return
                const next=ordered.slice()
                const item=next.splice(from,1)[0]
                next.splice(to,0,item)
                ordered=next
            }
            function save() {root.request("native:sequence:set:"+JSON.stringify(ordered))}
            Text {text:"按当前步骤排序 · "+ordered.length+" 项";color:root.sub;font.pixelSize:13}
            ListView {
                width:parent.width;height:parent.height-122;clip:true;spacing:3
                model:sequencePage.ordered
                delegate:Rectangle {
                    required property string modelData
                    required property int index
                    readonly property var step:(root.state.steps || []).find(s=>s.id===modelData) || ({})
                    width:ListView.view.width;height:52;radius:13
                    color:index===root.state.current ? "#0066cf" : Qt.alpha(root.ink,.055)
                    Row {
                        anchors.fill:parent;anchors.margins:8;spacing:7
                        Text {text:(index+1)+"";color:index===root.state.current?"white":root.sub;font.pixelSize:13;width:20;anchors.verticalCenter:parent.verticalCenter}
                        Column {
                            width:parent.width-118;anchors.verticalCenter:parent.verticalCenter
                            Text {text:step.title||"步骤";textFormat:Text.PlainText;color:index===root.state.current?"white":root.ink;font.pixelSize:13;font.weight:Font.Medium;elide:Text.ElideRight;width:parent.width}
                            Text {text:(step.point||"")+" · "+(step.range||"");color:index===root.state.current?"#d7ebff":root.sub;font.pixelSize:10;elide:Text.ElideRight;width:parent.width}
                        }
                        Action {label:"↑";ink:index===root.state.current?"white":root.ink;implicitWidth:30;implicitHeight:32;onInvoked:sequencePage.move(index,index-1)}
                        Action {label:"↓";ink:index===root.state.current?"white":root.ink;implicitWidth:30;implicitHeight:32;onInvoked:sequencePage.move(index,index+1)}
                        Action {label:"›";ink:index===root.state.current?"white":root.ink;implicitWidth:30;implicitHeight:32;onInvoked:root.request("native:step:"+step.index)}
                    }
                }
            }
            Row {
                spacing:5
                Action {label:"保存顺序";ink:root.ink;active:true;onInvoked:sequencePage.save()}
                Action {label:"全部步骤";ink:root.ink;onInvoked:sequencePage.ordered=(root.state.steps||[]).map(s=>s.id)}
                Action {label:"AI 规划";ink:root.ink;onInvoked:root.request("native:open:pilot")}
                Action {label:"启动";ink:root.ink;onInvoked:root.request("native:open:sequence")}
            }
        }
    }
    Component {
        id:bench
        Column {
            spacing:12
            Text {text:root.state.benchBusy?"正在读取本机 openEXP 能力…":root.state.benchAvailable?"本机 openEXP 可用 · 型号能力读取完成":"本机 openEXP 未就绪";color:root.ink;font.pixelSize:16;font.weight:Font.DemiBold}
            Text {width:parent.width;wrapMode:Text.WordWrap;text:root.state.benchMessage||"型号能力查询不会连接仪器或改变设备状态。";color:root.sub;font.pixelSize:12}
            Row {spacing:8
                Action {label:root.state.benchBusy?"读取中…":"刷新能力";ink:root.ink;enabled:!root.state.benchBusy;onInvoked:root.request("bench:refresh")}
                Action {label:"打开完整仪器管理";ink:root.ink;active:true;onInvoked:root.request("native:open:bench")}
            }
            ListView {
                width:parent.width;height:parent.height-110;clip:true;spacing:5
                model:root.state.benchModels||[]
                delegate:Rectangle {
                    required property var modelData
                    width:ListView.view.width;height:58;radius:14;color:Qt.alpha(root.ink,.055)
                    Row {anchors.fill:parent;anchors.margins:12;spacing:10
                        Column {width:parent.width-100
                            Text {text:modelData.label||modelData.id;textFormat:Text.PlainText;color:root.ink;font.pixelSize:14;font.weight:Font.Medium}
                            Text {text:modelData.kind+" · "+modelData.channels+" 通道";color:root.sub;font.pixelSize:11}
                        }
                        Text {width:92;text:(modelData.quantities||[]).join(" · ");color:root.sub;font.pixelSize:11;wrapMode:Text.WordWrap;anchors.verticalCenter:parent.verticalCenter}
                    }
                }
            }
            Text {text:"实机连接、方案执行、输出控制和读数写入仍需要在完整仪器流程中逐项确认。";width:parent.width;wrapMode:Text.WordWrap;color:root.sub;font.pixelSize:12}
        }
    }
    Component {
        id: device
        Column {
            spacing:14
            Text {text:"读数来源";color:root.sub;font.pixelSize:13}
            Row {
                spacing:8
                Action {label:"模拟仪表";ink:root.ink;active:root.state.instrumentMode==="demo";onInvoked:root.request("device:mode:demo")}
                Action {label:"手动输入";ink:root.ink;active:root.state.instrumentMode==="manual";onInvoked:root.request("device:mode:manual")}
                Action {label:"openEXP";ink:root.ink;active:root.state.instrumentMode==="openexp";onInvoked:root.request("device:mode:openexp")}
            }
            Text {text:"当前设备 · "+(root.state.instrumentModel||"未配置");color:root.ink;font.pixelSize:15}
            Rectangle {
                width:parent.width;height:46;radius:13;color:Qt.alpha(root.ink,.055)
                TextInput {
                    id:resource
                    anchors.fill:parent;anchors.margins:12
                    text:root.state.instrumentResource||""
                    color:root.ink;font.pixelSize:14
                    selectByMouse:true
                    verticalAlignment:TextInput.AlignVCenter
                    Accessible.name:"仪器 VISA 地址"
                    clip:true
                }
            }
            Row {
                spacing:8
                Action {label:"应用";ink:root.ink;active:true;onInvoked:root.request("device:apply:"+resource.text)}
                Action {label:"型号、通道与能力";ink:root.ink;onInvoked:root.request("native:open:device")}
                Action {label:"仪器管理中心";ink:root.ink;onInvoked:root.request("native:open:bench")}
            }
            Text {
                width:parent.width;wrapMode:Text.WordWrap;color:root.sub;font.pixelSize:12
                text:"实机读取沿用原来的接线确认、测量范围和 openEXP 安全流程。保存的地址仍由主工作台管理。"
            }
        }
    }
    Component {
        id: circuit
        Column {
            spacing:8
            Text {text:root.state.name+" · "+root.state.format+" · "+(root.state.components || []).length+" 个器件";color:root.sub;font.pixelSize:13}
            ListView {
                width:parent.width;height:parent.height-105;clip:true;spacing:3
                model:root.state.components || []
                delegate:Rectangle {
                    required property var modelData
                    width:ListView.view.width;height:44;radius:12
                    color:Qt.alpha(root.ink,.05)
                    Row {
                        anchors.fill:parent;anchors.margins:11;spacing:10
                        Text {text:modelData.ref;color:root.ink;font.pixelSize:14;font.weight:Font.DemiBold;width:58}
                        Text {text:modelData.value;color:root.ink;font.pixelSize:14;width:parent.width-200;elide:Text.ElideRight}
                        Text {text:modelData.module+" · "+modelData.side;color:root.sub;font.pixelSize:12;width:112;elide:Text.ElideRight}
                    }
                    TapHandler {onTapped:root.request("native:component:"+modelData.ref)}
                }
            }
            Row {
                spacing:8
                Action {label:"图层与机械结构";ink:root.ink;onInvoked:root.request("native:open:explore")}
                Action {label:"资料与拓扑";ink:root.ink;onInvoked:root.request("native:open:explore")}
            }
        }
    }
    Component {
        id: settings
        Column {
            id:settingsForm
            spacing:12
            property string provider:root.state.aiProvider||"openai"
            property string base:root.state.aiBase||""
            property string model:root.state.aiModel||""
            property string secret:""
            Text {text:"外观";color:root.sub;font.pixelSize:13}
            Row {
                spacing:8
                Repeater {
                    model:[["浅色","light"],["深色","dark"],["跟随系统","auto"]]
                    Action {
                        required property var modelData
                        label:modelData[0];ink:root.ink;active:root.state.theme===modelData[1]
                        onInvoked:root.request("native:theme:"+modelData[1])
                    }
                }
            }
            Text {text:"运行环境、仪器地址和 AI 密钥仍由原设置流程管理。";color:root.sub;font.pixelSize:13;wrapMode:Text.WordWrap;width:parent.width}
            Text {text:"AI 模型";color:root.ink;font.pixelSize:17;font.weight:Font.DemiBold}
            Row {
                spacing:8
                Action {label:"OpenAI 兼容";ink:root.ink;active:settingsForm.provider==="openai";onInvoked:settingsForm.provider="openai"}
                Action {label:"Anthropic";ink:root.ink;active:settingsForm.provider==="anthropic";onInvoked:settingsForm.provider="anthropic"}
            }
            Text {text:"服务地址";color:root.sub;font.pixelSize:12}
            Rectangle {
                width:parent.width;height:42;radius:12;color:Qt.alpha(root.ink,.055)
                TextInput {anchors.fill:parent;anchors.margins:11;text:settingsForm.base;color:root.ink;selectByMouse:true;verticalAlignment:TextInput.AlignVCenter;onTextEdited:settingsForm.base=text}
            }
            Text {text:"模型名称";color:root.sub;font.pixelSize:12}
            Rectangle {
                width:parent.width;height:42;radius:12;color:Qt.alpha(root.ink,.055)
                TextInput {anchors.fill:parent;anchors.margins:11;text:settingsForm.model;color:root.ink;selectByMouse:true;verticalAlignment:TextInput.AlignVCenter;onTextEdited:settingsForm.model=text}
            }
            Text {text:"API 密钥 · 留空时保留当前窗口内存中的密钥";color:root.sub;font.pixelSize:12}
            Rectangle {
                width:parent.width;height:42;radius:12;color:Qt.alpha(root.ink,.055)
                TextInput {anchors.fill:parent;anchors.margins:11;text:settingsForm.secret;color:root.ink;echoMode:TextInput.Password;selectByMouse:true;verticalAlignment:TextInput.AlignVCenter;onTextEdited:settingsForm.secret=text}
            }
            Action {label:"仪器设置";ink:root.ink;onInvoked:root.request("native:open:device")}
            Row {
                spacing:8
                Action {label:root.state.aiBusy?"测试中…":"测试连接";ink:root.ink;enabled:!root.state.aiBusy;onInvoked:root.request("native:ai:test")}
                Action {
                    label:"保存 AI 配置";ink:root.ink;active:true
                    onInvoked:root.request("native:ai:config:"+JSON.stringify({provider:settingsForm.provider,baseUrl:settingsForm.base,model:settingsForm.model,apiKey:settingsForm.secret}))
                }
            }
            Text {width:parent.width;wrapMode:Text.WordWrap;text:root.state.aiError||"";visible:text.length>0;color:"#ff716e";font.pixelSize:12}
            Text {width:parent.width;wrapMode:Text.WordWrap;text:root.state.aiAnswer||"";visible:text.length>0;color:root.ink;font.pixelSize:12}
            Action {label:"完整偏好设置";ink:root.ink;onInvoked:root.request("native:open:preferences")}
        }
    }
    Component {
        id: pilot
        Column {
            spacing:12
            Text {text:"AI 调试向导";color:root.ink;font.pixelSize:17;font.weight:Font.DemiBold}
            Text {text:"当前测点 · "+(root.state.point?.ref||"—")+" → "+(root.state.ground?.ref||"—");color:root.sub;font.pixelSize:13}
            Text {text:root.state.reading?"当前读数 · "+root.state.reading+" "+root.state.unit+" · "+(root.state.verdict||"待确认"):"尚无当前读数";color:root.sub;font.pixelSize:13}
            Rectangle {
                width:parent.width;height:108;radius:14;color:Qt.alpha(root.ink,.055)
                TextEdit {
                    id:question
                    anchors.fill:parent;anchors.margins:12
                    textFormat:TextEdit.PlainText
                    wrapMode:TextEdit.Wrap
                    color:root.ink
                    font.pixelSize:14
                    selectByMouse:true
                    Accessible.name:"AI 调试问题"
                    property string placeholder:"描述现象或输入要排查的问题"
                    Text {
                        anchors.fill:parent
                        text:question.placeholder
                        color:root.sub
                        visible:question.text.length===0
                        font:question.font
                        wrapMode:Text.WordWrap
                    }
                }
            }
            Row {
                spacing:8
                Action {label:root.state.aiBusy?"分析中…":"分析当前测量";ink:root.ink;active:true;enabled:!root.state.aiBusy&&question.text.trim().length>0;onInvoked:root.request("native:ai:ask:"+JSON.stringify(question.text))}
                Action {label:"模型设置";ink:root.ink;onInvoked:root.page="settings"}
            }
            Text {width:parent.width;wrapMode:Text.WordWrap;text:root.state.aiError||"";visible:text.length>0;color:"#ff716e";font.pixelSize:12}
            Rectangle {
                width:parent.width;height:Math.min(220,reply.implicitHeight+24);radius:14
                visible:(root.state.aiAnswer||"").length>0;color:Qt.alpha(root.ink,.055)
                Text {id:reply;anchors.fill:parent;anchors.margins:12;text:root.state.aiAnswer||"";textFormat:Text.PlainText;color:root.ink;wrapMode:Text.WordWrap;font.pixelSize:13}
            }
            Text {width:parent.width;wrapMode:Text.WordWrap;text:"模型建议仅作参考，不会操作仪器；读数判定仍由本地测试条件决定。";color:root.sub;font.pixelSize:12}
        }
    }
    Component {
        id: home
        Column {
            spacing:16
            Text {text:root.state.name;color:root.ink;font.pixelSize:28;font.weight:Font.DemiBold}
            Text {text:(root.state.format||"本地工程")+" · "+(root.state.components||[]).length+" 个器件 · "+(root.state.total||0)+" 项测试 · "+(root.state.historyCount||0)+" 条记录";color:root.sub;font.pixelSize:14}
            Row {
                spacing:8
                Action {label:"继续调试";ink:root.ink;active:true;onInvoked:root.page=""}
                Action {label:"引导调试";ink:root.ink;onInvoked:root.page="pilot"}
                Action {label:"自动化测试";ink:root.ink;onInvoked:root.page="bench"}
            }
            Text {text:"当前测点 · "+root.state.point?.ref+" → "+root.state.ground?.ref;color:root.sub;font.pixelSize:14}
        }
    }
    Component {
        id: launch
        Column {
            spacing:15
            Text {
                width:parent.width
                text:root.page==="pilot" ? "逐点测量 · 按结果继续 · 随时复核异常" :
                     root.page==="bench" ? "连接、配置与编排仪器。实机动作沿用原确认和保护流程。" :
                     root.page==="device" ? "当前来源 · "+root.state.device :
                     root.page==="wave" ? "读取缓存波形或导入 CSV。波形分析仍使用原采样规则。" : root.page
                color:root.ink;font.pixelSize:16;wrapMode:Text.WordWrap
            }
            Action {
                label:root.page==="pilot"?"打开 AI 调试向导":
                      root.page==="bench"?"打开仪器管理中心":
                      root.page==="device"?"切换读数来源":
                      root.page==="wave"?"打开波形工作台":"打开完整功能"
                ink:root.ink;active:true
                onInvoked:root.request("native:open:"+({
                    pilot:"pilot",bench:"bench",device:"device",wave:"wave"
                })[root.page])
            }
        }
    }
}
